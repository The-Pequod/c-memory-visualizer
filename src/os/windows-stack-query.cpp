//
#include <Windows.h>
#include <iostream>
#include <string>
#include <cstdint>

int main(int argc, char* argv[])
{
    if(argc != 3) return 1;

    const DWORD processId{std::stoul(argv[1])};

    HANDLE processHandle = OpenProcess(
        PROCESS_QUERY_INFORMATION,
        FALSE,
        processId
    );

    const auto stackPointerValue = std::stoull(argv[2]);
    const auto stackPointer = reinterpret_cast<LPCVOID>(stackPointerValue);
    MEMORY_BASIC_INFORMATION info{};


    if(VirtualQueryEx(processHandle, stackPointer, &info, sizeof(info)) == 0)
    {
        CloseHandle(processHandle);
        return 1;
    }

    else
    {
        const auto stackAllocationBase{info.AllocationBase};

        auto nextAddress = reinterpret_cast<std::uintptr_t>(info.BaseAddress) + info.RegionSize;

        while(true)
        {
            MEMORY_BASIC_INFORMATION nextInfo{};

            if(VirtualQueryEx(processHandle, reinterpret_cast<LPCVOID>(nextAddress), &nextInfo, sizeof(nextInfo)) == 0)
            {
                CloseHandle(processHandle);
                return 1;
            }

            if(nextInfo.State == MEM_FREE || nextInfo.AllocationBase != stackAllocationBase)
            {
                std::cout << std::hex << std::noshowbase;

                std::cout << reinterpret_cast<std::uintptr_t>(stackAllocationBase) << '\n';
                std::cout << nextAddress << '\n';
                break;
            }

            nextAddress = reinterpret_cast<std::uintptr_t>(nextInfo.BaseAddress) + nextInfo.RegionSize;
        }
        
        CloseHandle(processHandle);
    }
}