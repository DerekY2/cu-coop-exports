// Content script: Injects a "Download CSV" button next to Clear Sort
// on https://mysuccess.carleton.ca/myAccount/co-op/applications.htm

(function () {
    'use strict';

    const DEFAULT_COLUMNS = [
        { index: 4, header: 'Company Name' },
        { index: 3, header: 'Position Title' },
        { index: 13, header: 'Location' },
    ];

    // Wait for the page to be fully loaded (the grid may load dynamically)
    function waitForElement(selector, callback, maxAttempts = 20) {
        let attempts = 0;
        const interval = setInterval(() => {
            const el = document.querySelector(selector);
            attempts++;
            if (el) {
                clearInterval(interval);
                callback(el);
            } else if (attempts >= maxAttempts) {
                clearInterval(interval);
            }
        }, 500);
    }

    function downloadCSV(columns) {
        const gridBox = document.getElementById('na_studentApplicationGrid_gridBox');
        if (!gridBox) {
            alert('Applications Znot found! Make sure you are on your MySuccess applications page.');
            return;
        }

        const table = gridBox.querySelector('table');
        if (!table) {
            alert('Table not found inside the grid box!');
            return;
        }

        const rows = table.querySelectorAll('tbody tr');
        const headers = columns.map(c => c.header);
        const csvRows = [headers.join(',')];
        const maxIndex = Math.max(...columns.map(c => c.index));

        rows.forEach((row) => {
            const cells = row.querySelectorAll('td[role="gridcell"]');
            if (cells.length < maxIndex) return;

            const escape = (field) => {
                if (field.includes(',') || field.includes('"') || field.includes('\n')) {
                    return `"${field.replace(/"/g, '""')}"`;
                }
                return field;
            };

            const values = columns.map(c => escape(cells[c.index].textContent.trim()));
            csvRows.push(values.join(','));
        });

        const csvContent = csvRows.join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = url;
        link.download = 'applications.csv';
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();

        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    // Find the "Clear Sort" button and inject our button next to it
    function injectButton(clearSortBtn) {
        // Don't inject twice
        if (document.getElementById('carleton-csv-download-btn')) return;

        const downloadBtn = document.createElement('a');
        downloadBtn.id = 'carleton-csv-download-btn';
        downloadBtn.href = 'javascript:void(0);';
        downloadBtn.className = 'btn btn-mini';
        downloadBtn.style.marginRight = '5px';
        downloadBtn.style.backgroundColor = '#2d2a45';
        downloadBtn.style.color = '#ffffff';
        downloadBtn.style.border = '1px solid #3d3a55';
        downloadBtn.textContent = 'Export CSV';
        downloadBtn.title = 'Export applications as CSV';

        downloadBtn.addEventListener('click', (e) => {
            e.preventDefault();
            // Read current column config from storage
            chrome.storage.local.get('csv-columns', (result) => {
                const columns = result['csv-columns'] || DEFAULT_COLUMNS;
                downloadCSV(columns);
            });
        });

        // Insert right before the Clear Sort button
        clearSortBtn.parentNode.insertBefore(downloadBtn, clearSortBtn);
    }

    function removeButton() {
        const btn = document.getElementById('carleton-csv-download-btn');
        if (btn) {
            btn.remove();
        }
    }

    let showButton = true;

    // Check storage to decide whether to show the button
    chrome.storage.local.get('show-csv-btn', (result) => {
        showButton = result['show-csv-btn'] === undefined ? true : result['show-csv-btn'];
        if (showButton) {
            waitForElement('.na_studentApplicationGrid_clearSort', injectButton);
        }
    });

    // Listen for storage changes to dynamically show/hide
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes['show-csv-btn']) {
            showButton = changes['show-csv-btn'].newValue;
            if (showButton) {
                waitForElement('.na_studentApplicationGrid_clearSort', injectButton);
            } else {
                removeButton();
            }
        }
    });

    // Watch for grid refreshes (e.g. changing items per page, pagination)
    // The grid rebuild removes our button, so we re-inject when the Clear Sort reappears
    const observer = new MutationObserver(() => {
        if (!showButton) return;
        const clearSortBtn = document.querySelector('.na_studentApplicationGrid_clearSort');
        const existingBtn = document.getElementById('carleton-csv-download-btn');
        if (clearSortBtn && !existingBtn) {
            injectButton(clearSortBtn);
        }
    });

    observer.observe(document.body, { childList: true, subtree: true });
})();
