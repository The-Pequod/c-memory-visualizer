import { createHtmlElement, describeVariableLocation, findSearchHtml } from "./webview-elements.js";
import { getFunctionNameFromKey } from "./variable-and-heap-map.js";

export class SearchManager
{
    constructor(openVariableWindow)
    {
        this.openVariableWindow = openVariableWindow;

        this.searchHtml = findSearchHtml();

        this.variableMap = new Map();
        this.searchResultMap = new Map();
        this.selectedVariableKey = undefined;
        this.selectionMadeByUser = false;

        this.noResultsMessage = createHtmlElement("div", "no-results", "No matching collected variables.");
        this.noResultsMessage.hidden = true;
        this.searchHtml.searchResults.appendChild(this.noResultsMessage);

        const searchInput = this.searchHtml.searchInput;
        searchInput.value = "";

        searchInput.addEventListener("focus", () => this.showSearchResults());
        searchInput.addEventListener("click", () => this.showSearchResults());

        searchInput.addEventListener("input", () => this.handleSearchInput());

        searchInput.addEventListener("keydown", event => this.handleSearchKey(event));

        document.addEventListener("pointerdown", event =>
        {
            if (!event.target.closest(".webview-header")) {
                this.hideSearchResults();
            }
        });
    }

    updateSearchResults()
    {
        for (const [variableKey, searchResult] of this.searchResultMap) {
            if (!this.variableMap.has(variableKey)) {
                searchResult.button.remove();
                this.searchResultMap.delete(variableKey);
            }
        }

        for (const [variableKey, rootVariable] of this.variableMap) {
            let searchResult = this.searchResultMap.get(variableKey);
            if (!searchResult) {
                searchResult = this.createSearchResult(variableKey);
                this.searchResultMap.set(variableKey, searchResult);
                this.searchHtml.searchResults.appendChild(searchResult.button);
            }

            searchResult.name.textContent = rootVariable.name;
            const functionName = getFunctionNameFromKey(variableKey);
            const location = describeVariableLocation(rootVariable.memoryRegion, functionName);
            searchResult.detail.textContent = [rootVariable.type, location, rootVariable.address].join(" · ");
        }

        this.renderSearchResults();
    }


    createSearchResult(variableKey)
    {
        const button = createHtmlElement("button", "search-result");
        button.type = "button";
        button.dataset.variableKey = variableKey;
        button.hidden = true;
        button.addEventListener("click", () =>
        {
            this.selectSearchResult(variableKey, false, true);
            this.openVariableWindow(variableKey);
            this.searchHtml.searchInput.focus({ preventScroll: true });
            this.hideSearchResults();
        });
        button.addEventListener("pointermove", () => this.selectSearchResult(variableKey, false, true));

        const label = createHtmlElement("div", "search-result-text");
        const name = createHtmlElement("div", "search-result-name");
        const detail = createHtmlElement("div", "search-result-detail");
        label.append(name, detail);

        const addedLabel = createHtmlElement("span", "search-result-added", "Added");
        addedLabel.hidden = true;
        button.append(label, addedLabel);
        return { button, name, detail, addedLabel };
    }

    handleSearchInput()
    {
        this.selectionMadeByUser = false;
        this.renderSearchResults();
        this.showSearchResults();
    }

    renderSearchResults()
    {
        for (const searchResult of this.searchResultMap.values()) {
            searchResult.button.hidden = true;
        }
        this.noResultsMessage.hidden = true;

        if (!this.searchHtml.searchInput.value.trim()) {
            this.selectSearchResult(undefined);
            this.hideSearchResults();
            return;
        }

        const searchMatches = this.collectSearchMatches();
        this.updateDefaultSelection(searchMatches);

        for (const { variableKey } of searchMatches) {
            const button = this.searchResultMap.get(variableKey).button;
            button.hidden = false;
            this.searchHtml.searchResults.appendChild(button);
        }
        this.noResultsMessage.hidden = searchMatches.length !== 0;
    }

    collectSearchMatches()
    {
        const searchMatches = [];
        const query = this.searchHtml.searchInput.value.trim().toLocaleLowerCase();
        for (const [variableKey, rootVariable] of this.variableMap) {
            const matchPriority = this.getMatchPriority(rootVariable.name, query);
            if (matchPriority >= 0) {
                searchMatches.push({ variableKey, rootVariable, matchPriority });
            }
        }
    
        searchMatches.sort((first, second) =>
        {
            return first.matchPriority - second.matchPriority || first.rootVariable.name.localeCompare(second.rootVariable.name);
        });
        return searchMatches;
    }

    getMatchPriority(variableName, query)
    {
        const name = variableName.toLocaleLowerCase();
        if (name === query) {
            return 0;
        }
        if (name.startsWith(query)) {
            return 1;
        }
        return name.includes(query) ? 2 : -1;
    }

    updateDefaultSelection(searchMatches)
    {
        const selectedMatchExists = searchMatches.some(match => match.variableKey === this.selectedVariableKey);
    
        if (this.selectionMadeByUser && selectedMatchExists) {
            return;
        }
    
        this.selectionMadeByUser = false;
        let exactMatchCount = 0;
    
        for (const searchMatch of searchMatches) {
            if (searchMatch.matchPriority === 0) {
                ++exactMatchCount;
            }
        }
    
        // Let the user choose the scope when multiple variables match exactly.
        const defaultKey = exactMatchCount > 1 ? undefined : searchMatches[0]?.variableKey;
        this.selectSearchResult(defaultKey);
    }




    handleSearchKey(event)
    {
        // Ignore Enter during IME composition and repeated key presses.
        if (event.isComposing || event.keyCode === 229) {
            return;
        }
    
        if (event.key === "Escape") {
            this.hideSearchResults();
            return;
        }
    
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            this.moveSearchSelection(event.key);
            return;
        }
    
        if (event.key === "Enter") {
            event.preventDefault();
    
            if (event.repeat || this.searchHtml.searchResults.hidden) {
                return;
            }
    
            this.searchResultMap.get(this.selectedVariableKey)?.button.click();
        }
    }

    moveSearchSelection(arrowKey)
    {
        if (this.searchHtml.searchResults.hidden) {
            this.showSearchResults();
    
            if (this.selectedVariableKey !== undefined) {
                return;
            }
        }
    
        const resultButtons = [...this.searchHtml.searchResults.querySelectorAll(".search-result:not([hidden])")];
        const currentIndex = resultButtons.findIndex(button => button.dataset.variableKey === this.selectedVariableKey);
        let nextIndex;
    
        if (currentIndex < 0) {
            if (arrowKey === "ArrowDown") {
                nextIndex = 0;
            }
            else {
                nextIndex = resultButtons.length - 1;
            }
        }
        else {
            let direction = 1;
            if (arrowKey === "ArrowUp") {
                direction = -1;
            }
    
            nextIndex = Math.max(0, Math.min(resultButtons.length - 1, currentIndex + direction));
        }
    
        if (resultButtons[nextIndex]) {
            const variableKey = resultButtons[nextIndex].dataset.variableKey;
            this.selectSearchResult(variableKey, true, true);
        }
    }

    selectSearchResult(variableKey, shouldScroll = false, selectedByUser = false)
    {
        const selectedButton = this.searchResultMap.get(variableKey)?.button;
        if (this.selectedVariableKey !== variableKey) {
            this.searchResultMap.get(this.selectedVariableKey)?.button.classList.remove("is-selected");
            selectedButton?.classList.add("is-selected");
            this.selectedVariableKey = variableKey;
        }
        if (selectedByUser) {
            this.selectionMadeByUser = true;
        }

        if (selectedButton && !this.searchHtml.searchResults.hidden && shouldScroll) {
            selectedButton.scrollIntoView({ block: "nearest" });
        }
    }

    showSearchResults()
    {
        this.searchHtml.searchResults.hidden = !this.searchHtml.searchInput.value.trim();
    }

    hideSearchResults()
    {
        this.searchHtml.searchResults.hidden = true;
    }


    updateAddedLabels(variableKey, isOpen)
    {
        const searchResult = this.searchResultMap.get(variableKey);
        if (searchResult) {
            searchResult.addedLabel.hidden = !isOpen;
        }
    }
}
