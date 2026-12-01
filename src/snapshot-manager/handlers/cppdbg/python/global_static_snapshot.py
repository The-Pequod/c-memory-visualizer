import os
from itertools import chain

import gdb

from variable_snapshot import create_variable_snapshot


global_and_static_variable_lists = None
process_identity = None


def collect_global_and_static_variables():
    global global_and_static_variable_lists, process_identity
    inferior = gdb.selected_inferior()
    executable = inferior.progspace.filename
    current_process = (inferior.num, inferior.pid, executable)

    if global_and_static_variable_lists is None or current_process != process_identity:
        seen_addresses = {"globals": set(), "statics": set()}
        global_and_static_variable_lists = {"globals": [], "statics": []}
        for symtab, has_functions in find_source_tables(executable):
            static_block = symtab.static_block()
            blocks = chain(function_blocks(symtab, static_block, has_functions),
                           ((symtab.global_block(), None), (static_block, None)))
            for block, function_name in blocks:
                category = "globals" if block.is_global else "statics"
                for symbol in block:
                    if not symbol.is_variable or symbol.addr_class != gdb.SYMBOL_LOC_STATIC:
                        continue
                    value = symbol.value()
                    if value.is_optimized_out or value.address is None:
                        continue
                    address = int(value.address)
                    if address not in seen_addresses[category]:
                        seen_addresses[category].add(address)
                        global_and_static_variable_lists[category].append((symbol, function_name))
        process_identity = current_process

    global_and_static_snapshots = {"globals": [], "statics": []}
    for category, variables_in_category in global_and_static_variable_lists.items():
        for symbol, function_name in variables_in_category:
            value = symbol.value()
            if value.is_optimized_out or value.address is None:
                continue
            variable_snapshot = create_variable_snapshot(value, symbol.name)
            if function_name:
                variable_snapshot["functionName"] = function_name
            global_and_static_snapshots[category].append(variable_snapshot)
    return global_and_static_snapshots


def find_source_tables(executable):
    executable = os.path.normcase(os.path.realpath(executable))
    function_domain = (gdb.SYMBOL_FUNCTION_DOMAIN if hasattr(gdb, "SYMBOL_FUNCTION_DOMAIN")
                       else gdb.SYMBOL_FUNCTIONS_DOMAIN)
    seen_files = set()
    for command, domain in (("-symbol-info-functions", function_domain), ("-symbol-info-variables", gdb.SYMBOL_VAR_DOMAIN)):
        has_functions = command == "-symbol-info-functions"
        for source in gdb.execute_mi(command)["symbols"].get("debug", []):
            filename = source.get("fullname")
            if not filename or filename in seen_files:
                continue
            for entry in source["symbols"]:
                name = entry["name"]
                candidates = [gdb.lookup_global_symbol(name, domain), *gdb.lookup_static_symbols(name, domain)]
                symtab = next((symbol.symtab for symbol in candidates if matches_source(symbol, executable, filename)), None)
                if symtab is not None:
                    seen_files.add(filename)
                    yield symtab, has_functions
                    break


def matches_source(symbol, executable, filename):
    if symbol is None or symbol.symtab is None or symbol.symtab.fullname() != filename:
        return False
    objfile = symbol.symtab.objfile
    owner = objfile.owner or objfile
    return os.path.normcase(os.path.realpath(owner.filename)) == executable


def function_blocks(symtab, static_block, has_functions):
    if hasattr(static_block, "subblocks"):
        pending = [(block, None) for block in static_block.subblocks]
        while pending:
            block, function_name = pending.pop()
            if block.function is not None:
                function_name = block.function.name
            if function_name:
                yield block, function_name
            pending.extend((child, function_name) for child in block.subblocks)
        return

    if not has_functions:
        return
    seen_addresses = set()
    for line in symtab.linetable() or []:
        address = line.pc
        if address in seen_addresses:
            continue
        seen_addresses.add(address)

        scopes = []
        block = gdb.block_for_pc(address)
        while block is not None and not (block.is_global or block.is_static):
            scopes.append(block)
            if block.function is not None:
                for scope in scopes:
                    yield scope, block.function.name
                break
            block = block.superblock
