// All available table columns (0-based gridcell td indices)
const ALL_COLUMNS = [
    { index: 1, defaultHeader: 'Term' },
    { index: 2, defaultHeader: 'Job ID' },
    { index: 3, defaultHeader: 'Job Title' },
    { index: 4, defaultHeader: 'Organization' },
    { index: 5, defaultHeader: 'Division' },
    { index: 6, defaultHeader: 'Application Package' },
    { index: 7, defaultHeader: 'Application Status' },
    { index: 8, defaultHeader: 'Application Deadline' },
    { index: 9, defaultHeader: 'Application Submitted On' },
    { index: 10, defaultHeader: 'Application Submitted By' },
    { index: 11, defaultHeader: 'Openings' },
    { index: 12, defaultHeader: 'Long Term Placement' },
    { index: 13, defaultHeader: 'Location' },
    { index: 14, defaultHeader: 'City' },
];

const PRESETS = {
    simplify: [
        { index: 4, header: 'Company Name' },
        { index: 3, header: 'Position Title' },
        { index: 13, header: 'Location' },
    ],
    all: ALL_COLUMNS.map(c => ({ index: c.index, header: c.defaultHeader })),
};

// --- DOM refs ---
const downloadBtn = document.getElementById('download-csv-btn');
const statusMsg = document.getElementById('status-msg');
const showOnPage = document.getElementById('show-on-page');
const configToggle = document.getElementById('config-toggle');
const configBody = document.getElementById('config-body');
const configChevron = document.getElementById('config-chevron');
const presetSelect = document.getElementById('preset-select');
const columnList = document.getElementById('column-list');

// --- Toggle: show on page ---
showOnPage.addEventListener('change', () => {
    chrome.storage.local.set({ 'show-csv-btn': showOnPage.checked });
});

// --- Collapsible config ---
configToggle.addEventListener('click', () => {
    configBody.classList.toggle('hidden');
    configChevron.classList.toggle('open');
});

// --- Column config rendering ---
function renderColumns(selectedColumns, editable) {
    columnList.innerHTML = '';
    ALL_COLUMNS.forEach((col) => {
        const selected = selectedColumns.find(s => s.index === col.index);
        const checked = !!selected;
        const headerName = selected ? selected.header : col.defaultHeader;

        const row = document.createElement('div');
        row.className = 'column-row';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = checked;
        checkbox.dataset.index = col.index;
        checkbox.id = `col-${col.index}`;
        checkbox.disabled = !editable;

        const label = document.createElement('label');
        label.htmlFor = `col-${col.index}`;
        label.textContent = col.defaultHeader;
        label.className = 'col-label';

        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.className = 'col-name-input';
        nameInput.value = headerName;
        nameInput.placeholder = col.defaultHeader;
        nameInput.disabled = !editable || !checked;
        nameInput.dataset.index = col.index;

        if (editable) {
            checkbox.addEventListener('change', () => {
                nameInput.disabled = !checkbox.checked;
                saveCustomColumns();
            });

            nameInput.addEventListener('input', () => {
                saveCustomColumns();
            });
        }

        row.appendChild(checkbox);
        row.appendChild(label);
        row.appendChild(nameInput);
        columnList.appendChild(row);
    });
}

function getColumnsFromUI() {
    const cols = [];
    columnList.querySelectorAll('.column-row').forEach((row) => {
        const checkbox = row.querySelector('input[type="checkbox"]');
        const nameInput = row.querySelector('.col-name-input');
        if (checkbox.checked) {
            cols.push({
                index: parseInt(checkbox.dataset.index),
                header: nameInput.value.trim() || nameInput.placeholder,
            });
        }
    });
    return cols;
}

function saveCustomColumns() {
    const cols = getColumnsFromUI();
    // Save as both active columns and custom preset
    chrome.storage.local.set({
        'csv-columns': cols,
        'csv-custom-columns': cols,
    });
}

// --- Preset handling ---
presetSelect.addEventListener('change', () => {
    const preset = presetSelect.value;
    if (preset === 'custom') {
        // Load saved custom config
        chrome.storage.local.get('csv-custom-columns', (result) => {
            const customCols = result['csv-custom-columns'] || PRESETS.simplify;
            renderColumns(customCols, true);
            chrome.storage.local.set({
                'csv-columns': customCols,
                'csv-preset': 'custom',
            });
        });
    } else {
        // Load preset (read-only)
        const cols = PRESETS[preset];
        renderColumns(cols, false);
        chrome.storage.local.set({
            'csv-columns': cols,
            'csv-preset': preset,
        });
    }
});

// --- Download CSV ---
downloadBtn.addEventListener('click', () => {
    downloadBtn.disabled = true;
    statusMsg.textContent = 'Running...';
    statusMsg.className = 'status-msg';

    chrome.storage.local.get('csv-columns', (result) => {
        const columns = result['csv-columns'] || PRESETS.simplify;

        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            const tab = tabs[0];
            if (!tab) {
                showStatus('No active tab found.', 'error');
                downloadBtn.disabled = false;
                return;
            }

            chrome.scripting.executeScript(
                {
                    target: { tabId: tab.id },
                    func: doDownloadCSV,
                    args: [columns],
                },
                (results) => {
                    if (chrome.runtime.lastError) {
                        showStatus('Error: ' + chrome.runtime.lastError.message, 'error');
                    } else {
                        showStatus('CSV downloaded!', 'success');
                    }
                    downloadBtn.disabled = false;
                }
            );
        });
    });
});

// This function is serialized and injected into the page
function doDownloadCSV(columns) {
    const gridBox = document.getElementById('na_studentApplicationGrid_gridBox');
    if (!gridBox) {
        alert('Grid box not found! Make sure you are on the applications page.');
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

function showStatus(msg, type) {
    statusMsg.textContent = msg;
    statusMsg.className = 'status-msg ' + type;
    setTimeout(() => {
        statusMsg.textContent = '';
        statusMsg.className = 'status-msg';
    }, 3000);
}

// --- Init ---
function init() {
    chrome.storage.local.get(['show-csv-btn', 'csv-columns', 'csv-preset', 'csv-custom-columns'], (result) => {
        // Toggle state
        const showState = result['show-csv-btn'];
        showOnPage.checked = showState === undefined ? true : showState;

        // Preset & columns
        const preset = result['csv-preset'] || 'simplify';
        presetSelect.value = preset;

        if (preset === 'custom') {
            const customCols = result['csv-custom-columns'] || result['csv-columns'] || PRESETS.simplify;
            renderColumns(customCols, true);
        } else {
            const cols = PRESETS[preset] || PRESETS.simplify;
            renderColumns(cols, false);
        }
    });
}
init();
