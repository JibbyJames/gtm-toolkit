// DB Setup
const DB_NAME = 'gtmToolkitDB';
const DB_VERSION = 1;

function openDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('containers')) {
                db.createObjectStore('containers', { keyPath: 'containerId' });
            }
            if (!db.objectStoreNames.contains('versions')) {
                db.createObjectStore('versions', { keyPath: ['containerId', 'versionId'] });
            }
            if (!db.objectStoreNames.contains('processed')) {
                db.createObjectStore('processed', { keyPath: 'containerId' });
            }
            if (!db.objectStoreNames.contains('parsedDates')) {
                db.createObjectStore('parsedDates', { keyPath: 'containerId' });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function dbGet(storeName, key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function dbGetAll(storeName) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function dbPut(storeName, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = store.put(value);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

// State
let addedContainers = [];
let currentContainer = null;
let currentChart = null;
let currentChartData = null;

// Lookups
const variableTypeLookup = {
    "k": "1st Party Cookie", "aev": "Auto-Event Variable", "c": "Constant String", "ctv": "Container Version Number",
    "e": "Custom Event", "jsm": "Custom JavaScript", "v": "Data Layer Variable", "dbg": "Debug Mode",
    "d": "DOM Element", "f": "HTTP Referrer", "j": "JavaScript Variable", "smm": "Lookup Table",
    "r": "Random Number", "u": "URL", "remm": "Regex Table", "gas": "Google Analytics Settings", "uv": "Undefined JS"
};

const tagTypeLookup = {
    "html": "Custom HTML Tag", "img": "Custom Image Tag", "lcl": "Link Click Listener", "fsl": "Form Submit Listener",
    "cl": "Click Listener", "tl": "Timer Listener", "jel": "JavaScript Error Listener", "hl": "History Listener",
    "flc": "Floodlight Counter", "fls": "Floodlight Sales", "mpm": "Mediaplex - IFRAME MCT Tag",
    "mpr": "Mediaplex - Standard IMG ROI Tag", "tc": "Turn Conversion Tracking", "asp": "AdRoll Smart Pixel",
    "sp": "Google Ads Remarketing", "tdc": "Turn Data Collection", "awct-link": "Google Ads Conversion Tracking",
    "ms": "Marin Software", "_ta": "AdAdvisor", "bzi": "LinkedIn", "m6d": "Dstillery Universal Pixel",
    "vdc": "VisualDNA Conversion Tag", "ua": "Universal Analytics", "ga-tag": "Classic Google Analytics",
    "cts": "ClickTale Standard", "csm": "comScore Unified Digital Measurement", "awct": "Google Ads Conversion Tracking",
    "mobile-sp": "Google Ads Remarketing", "mobile-flc": "Floodlight Counter", "mobile-fls": "Floodlight Sales",
    "_fc": "Function Call", "mobile-ua": "Universal Analytics", "mobile-img": "Custom Image Tag",
    "tdsc": "TradeDoubler Sale Conversion", "baut": "Bing Ads Universal Tracking", "awc": "AWIN Conversion",
    "opt": "Optimize", "gclidw": "Conversion Linker", "awj": "AWIN Journey", "gaawc": "GA4 Configuration",
    "gaawe": "GA4 Event"
};

document.addEventListener('DOMContentLoaded', async () => {
    addedContainers = await dbGetAll('containers') || [];
    renderSidebar();
    if (addedContainers.length === 0) {
        showView('add-container');
    } else {
        selectContainer(addedContainers[0].containerId);
    }
});

function showView(viewId) {
    document.getElementById('view-add-container').classList.add('hidden');
    document.getElementById('view-container-detail').classList.add('hidden');
    document.getElementById('topbar-container-info').classList.add('hidden');

    document.querySelectorAll('.menu-item').forEach(el => el.classList.remove('active'));
    if (viewId === 'add-container') {
        document.getElementById('nav-add-container').classList.add('active');
    } else if (viewId === 'container-detail') {
        document.getElementById('topbar-container-info').classList.remove('hidden');
    }

    document.getElementById('view-' + viewId).classList.remove('hidden');
}

function renderSidebar() {
    const list = document.getElementById('added-containers-list');
    list.innerHTML = '';
    addedContainers.forEach(c => {
        const el = document.createElement('div');
        el.className = 'menu-item';
        if (currentContainer && currentContainer.containerId === c.containerId) {
            el.classList.add('active');
        }
        el.innerHTML = `
            <div style="width: 8px; height: 8px; border-radius: 50%; background: var(--accent);"></div>
            <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${c.name}</span>
        `;
        el.onclick = () => selectContainer(c.containerId);
        list.appendChild(el);
    });
}

async function loadAvailableContainers() {
    const btn = document.getElementById('btn-load-containers');
    const loader = document.getElementById('loading-containers');
    const list = document.getElementById('available-containers-list');

    btn.classList.add('hidden');
    loader.classList.remove('hidden');
    list.classList.add('hidden');

    try {
        const res = await fetch('/api/containers');
        const data = await res.json();
        if (data.error) throw new Error(data.error);

        list.innerHTML = '';
        if (data.containers.length === 0) {
            list.innerHTML = '<div class="empty-state">No containers found on this account.</div>';
        } else {
            data.containers.sort((a, b) => a.name.localeCompare(b.name));
            data.containers.forEach(c => {
                const isAdded = addedContainers.some(ac => ac.containerId === c.containerId);
                const card = document.createElement('div');
                card.className = 'card';
                card.innerHTML = `
                    <div>
                        <h3>${c.name}</h3>
                        <p>Account: ${c.accountId} | ID: ${c.publicId}</p>
                    </div>
                    <div>
                        <button class="${isAdded ? 'secondary' : ''}" style="width: auto;" 
                            ${isAdded ? 'disabled' : `onclick='addToWorkspace(${JSON.stringify(c)})'`}>
                            ${isAdded ? 'Added' : 'Add to Workspace'}
                        </button>
                    </div>
                `;
                list.appendChild(card);
            });
        }
    } catch (err) {
        list.innerHTML = `<div class="empty-state" style="color: #ef4444;">Error loading containers: ${err.message}</div>`;
    } finally {
        loader.classList.add('hidden');
        list.classList.remove('hidden');
        btn.classList.remove('hidden');
        btn.textContent = 'Reload Containers';
    }
}

async function addToWorkspace(container) {
    await dbPut('containers', container);
    addedContainers.push(container);
    renderSidebar();
    selectContainer(container.containerId);
}

async function selectContainer(containerId) {
    currentContainer = addedContainers.find(c => c.containerId === containerId);
    if (!currentContainer) return;

    renderSidebar();
    showView('container-detail');

    document.getElementById('detail-title').textContent = currentContainer.name;
    document.getElementById('detail-subtitle').textContent = `Account: ${currentContainer.accountId} | ${currentContainer.publicId}`;
    const gtmUrl = `https://tagmanager.google.com/#/container/accounts/${currentContainer.accountId}/containers/${currentContainer.containerId}/workspaces`;
    document.getElementById('gtm-link').href = gtmUrl;
    const gtmVersionsUrl = `https://tagmanager.google.com/#/versions/accounts/${currentContainer.accountId}/containers/${currentContainer.containerId}/versions`;
    document.getElementById('gtm-instruction-link').href = gtmVersionsUrl;

    switchPrimaryTab('history');
    await loadProcessedData();
}

function switchPrimaryTab(tabId) {
    document.querySelectorAll('.primary-tabs .tab').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.primary-content').forEach(el => el.classList.remove('active'));
    
    document.getElementById('ptab-' + tabId).classList.add('active');
    document.getElementById('pcontent-' + tabId).classList.add('active');
    
    // Default active secondary tab for primary
    if (tabId === 'components') switchSecondaryTab('components', 'tags');
}

function switchSecondaryTab(primaryId, tabId) {
    const parent = document.getElementById('pcontent-' + primaryId);
    parent.querySelectorAll('.secondary-tabs .tab').forEach(el => el.classList.remove('active'));
    parent.querySelectorAll('.secondary-content').forEach(el => el.classList.remove('active'));
    
    document.getElementById('stab-' + tabId).classList.add('active');
    document.getElementById('scontent-' + tabId).classList.add('active');
}

function delay(ms) {
    return new Promise(res => setTimeout(res, ms));
}

async function parseAndSaveData() {
    const rawData = document.getElementById('paste-area').value;
    const errorMsg = document.getElementById('parse-error');
    const btn = document.getElementById('btn-parse');

    if (!rawData.trim()) {
        errorMsg.textContent = "Please paste data first.";
        errorMsg.style.display = "inline";
        return;
    }

    errorMsg.style.display = "none";
    btn.textContent = "Parsing...";
    btn.disabled = true;

    try {
        const res = await fetch('/parse', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ clipboard_data: rawData })
        });

        const data = await res.json();
        if (data.error) throw new Error(data.error);

        // Save parsed dates
        await dbPut('parsedDates', { containerId: currentContainer.containerId, dates: data.versions });
        
        // Reprocess versions if we have historical data
        await processVersions();
        await loadProcessedData();
        
    } catch (err) {
        errorMsg.textContent = err.message;
        errorMsg.style.display = "inline";
    } finally {
        btn.textContent = "Parse and Save";
        btn.disabled = false;
        document.getElementById('paste-area').value = '';
        document.getElementById('date-modal').classList.add('hidden');
    }
}

async function wipeData() {
    if (confirm("Are you sure you want to wipe all local data? This cannot be undone.")) {
        window.indexedDB.deleteDatabase('gtmToolkitDB');
        localStorage.clear();
        location.reload();
    }
}

function copySnippet() {
    var copyText = document.getElementById("jsSnippet");
    copyText.select();
    copyText.setSelectionRange(0, 99999);
    navigator.clipboard.writeText(copyText.value).then(function () {
        showCopyMessage();
    }).catch(function (err) {
        document.execCommand("copy");
        showCopyMessage();
    });
}

function showCopyMessage() {
    var msg = document.getElementById("copyMessage");
    msg.style.display = "inline";
    setTimeout(function () { msg.style.display = "none"; }, 2000);
}

async function syncContainer() {
    document.getElementById('sync-progress-container').classList.remove('hidden');
    const progressText = document.getElementById('sync-progress-text');
    const progressBar = document.getElementById('sync-progress-bar');
    
    try {
        progressText.textContent = "Fetching version headers...";
        const res = await fetch(`/api/containers/${currentContainer.accountId}/${currentContainer.containerId}/version_headers`);
        const data = await res.json();
        if (data.error) throw new Error(data.error);

        const headers = data.version_headers;
        let missingVersions = [];
        
        // Find missing versions
        for (const h of headers) {
            const v = await dbGet('versions', [currentContainer.containerId, h.containerVersionId]);
            if (!v) {
                missingVersions.push(h);
            }
        }

        if (missingVersions.length > 0) {
            // Sort ascending by version id
            missingVersions.sort((a,b) => parseInt(a.containerVersionId) - parseInt(b.containerVersionId));
            
            for (let i = 0; i < missingVersions.length; i++) {
                const header = missingVersions[i];
                progressText.textContent = `Fetching version ${header.containerVersionId} (${i+1}/${missingVersions.length})...`;
                progressBar.style.width = `${((i)/missingVersions.length)*100}%`;
                
                const vRes = await fetch(`/api/containers/${currentContainer.accountId}/${currentContainer.containerId}/versions/${header.containerVersionId}`);
                const vData = await vRes.json();
                
                if (vData.error && vData.error.includes("429")) {
                     throw new Error("API Rate limit exceeded. Try again later.");
                } else if (vData.error) {
                     console.error("Error fetching version", header.containerVersionId, vData.error);
                } else {
                     await dbPut('versions', {
                         containerId: currentContainer.containerId,
                         versionId: header.containerVersionId,
                         data: vData.version
                     });
                }
                
                progressBar.style.width = `${((i+1)/missingVersions.length)*100}%`;
                await delay(1000); // 1 second delay to respect API limits
            }
        }
        
        progressText.textContent = "Processing relationships...";
        await processVersions();
        await loadProcessedData();
        
    } catch(err) {
        alert("Sync error: " + err.message);
    } finally {
        document.getElementById('sync-progress-container').classList.add('hidden');
    }
}

function getVariableReferences(objStr, variableIdsByName) {
    const varRefs = {};
    const regex = /{{(.*?)(?=)}}/g;
    let match;
    while ((match = regex.exec(objStr)) != null) {
        if (variableIdsByName[match[1]]) {
            varRefs[variableIdsByName[match[1]]] = true;
        }
    }
    return Object.keys(varRefs);
}

async function processVersions() {
    // Get all versions for this container
    const allStoredVersions = await dbGetAll('versions');
    const versions = allStoredVersions
        .filter(v => v.containerId === currentContainer.containerId)
        .sort((a,b) => parseInt(a.versionId) - parseInt(b.versionId));
        
    if (versions.length === 0) return;

    // Load parsed dates from DB to cross-reference
    const parsedDatesData = await dbGet('parsedDates', currentContainer.containerId);
    const parsedDates = parsedDatesData ? parsedDatesData.dates : [];
    const dateLookup = {};
    parsedDates.forEach(d => {
        // e.g. d.Version is 108
        dateLookup[d.Version] = { created: d.Created_Date, published: d.Published_Date };
    });

    let allTvts = { "tag": {}, "variable": {}, "trigger": {} };
    let activeTvts = { "tag": [], "variable": [], "trigger": [] };
    let statsData = [];

    // Latest relations
    let latestVariables = {};
    let latestTags = {};
    let latestTriggers = {};

    for (let v of versions) {
        const vData = v.data;
        const vNum = v.versionId;
        const vName = vData.name || '';
        
        // 1. Calculate current state relationships for this version
        const variableIdsByName = {};
        let currentVariables = {};
        let currentTriggers = {};
        let currentTags = {};

        (vData.variable || []).forEach(va => {
            variableIdsByName[va.name] = va.variableId;
            currentVariables[va.variableId] = {
                id: va.variableId,
                name: va.name,
                type: variableTypeLookup[va.type] || va.type,
                usedByTags: [],
                usedByTriggers: [],
                usedByVariables: [],
                usesVariables: getVariableReferences(JSON.stringify(va), variableIdsByName).map(vId => ({ id: vId, name: vData.variable.find(v=>v.variableId===vId)?.name || 'Unknown' })),
                apiContent: va
            };
        });

        (vData.trigger || []).forEach(tr => {
            currentTriggers[tr.triggerId] = {
                id: tr.triggerId,
                name: tr.name,
                type: tr.type,
                firesTags: [],
                blocksTags: [],
                variables: getVariableReferences(JSON.stringify(tr), variableIdsByName).map(vId => ({ id: vId, name: currentVariables[vId] ? currentVariables[vId].name : 'Unknown' })),
                apiContent: tr
            };
        });

        (vData.tag || []).forEach(ta => {
            const firingTriggers = ta.firingTriggerId || [];
            const blockingTriggers = ta.blockingTriggerId || [];
            
            firingTriggers.forEach(ft => {
                if(currentTriggers[ft] && !currentTriggers[ft].firesTags.some(t => t.id === ta.tagId)) {
                    currentTriggers[ft].firesTags.push({ id: ta.tagId, name: ta.name });
                }
            });
            blockingTriggers.forEach(bt => {
                if(currentTriggers[bt] && !currentTriggers[bt].blocksTags.some(t => t.id === ta.tagId)) {
                    currentTriggers[bt].blocksTags.push({ id: ta.tagId, name: ta.name });
                }
            });

            currentTags[ta.tagId] = {
                id: ta.tagId,
                name: ta.name,
                type: tagTypeLookup[ta.type] || ta.type,
                firingTriggers: firingTriggers.map(ft => ({ id: ft, name: currentTriggers[ft] ? currentTriggers[ft].name : 'Unknown' })),
                blockingTriggers: blockingTriggers.map(bt => ({ id: bt, name: currentTriggers[bt] ? currentTriggers[bt].name : 'Unknown' })),
                variables: getVariableReferences(JSON.stringify(ta), variableIdsByName).map(vId => ({ id: vId, name: currentVariables[vId] ? currentVariables[vId].name : 'Unknown' })),
                apiContent: ta
            };
        });
        
        // Calculate Variable references array
        Object.values(currentTags).forEach(ta => {
            ta.variables.forEach(v => {
                if(currentVariables[v.id] && !currentVariables[v.id].usedByTags.some(t => t.id === ta.id)) {
                    currentVariables[v.id].usedByTags.push({ id: ta.id, name: ta.name });
                }
            });
        });
        Object.values(currentTriggers).forEach(tr => {
            tr.variables.forEach(v => {
                if(currentVariables[v.id] && !currentVariables[v.id].usedByTriggers.some(t => t.id === tr.id)) {
                    currentVariables[v.id].usedByTriggers.push({ id: tr.id, name: tr.name });
                }
            });
        });
        Object.values(currentVariables).forEach(va => {
            va.usesVariables.forEach(v => {
                if(currentVariables[v.id] && !currentVariables[v.id].usedByVariables.some(t => t.id === va.id)) {
                    currentVariables[v.id].usedByVariables.push({ id: va.id, name: va.name });
                }
            });
        });
        
        if (v === versions[versions.length-1]) {
            latestVariables = currentVariables;
            latestTriggers = currentTriggers;
            latestTags = currentTags;
        }

        // 2. Track Modifications
        const types = [
            { apiName: 'tag', idField: 'tagId', list: vData.tag || [], currentMap: currentTags },
            { apiName: 'variable', idField: 'variableId', list: vData.variable || [], currentMap: currentVariables },
            { apiName: 'trigger', idField: 'triggerId', list: vData.trigger || [], currentMap: currentTriggers }
        ];
        
        for (let typeObj of types) {
            const name = typeObj.apiName;
            const id = typeObj.idField;
            const items = typeObj.list;
            const currentMap = typeObj.currentMap;
            const currentVersionIds = [];

            for (let item of items) {
                const itemId = item[id];
                currentVersionIds.push(itemId);

                if (allTvts[name][itemId]) {
                    if (allTvts[name][itemId].fingerprint !== item.fingerprint) {
                        allTvts[name][itemId].name = item.name;
                        allTvts[name][itemId].fingerprint = item.fingerprint;
                        allTvts[name][itemId].lastModifiedVersion = vNum;
                        allTvts[name][itemId].lastModifiedDate = dateLookup[vNum] ? dateLookup[vNum].published : '';
                        if (!allTvts[name][itemId].modifiedVersionHistory.includes(vNum)) {
                            allTvts[name][itemId].modifiedVersionHistory.push(vNum);
                        }
                        allTvts[name][itemId].versionSnapshots[vNum] = currentMap[itemId];
                    }
                } else {
                    allTvts[name][itemId] = {
                        id: itemId,
                        name: item.name,
                        type: item.type,
                        fingerprint: item.fingerprint,
                        createdVersion: vNum,
                        createdDate: dateLookup[vNum] ? dateLookup[vNum].created : '',
                        lastModifiedVersion: vNum,
                        lastModifiedDate: dateLookup[vNum] ? dateLookup[vNum].published : '',
                        modifiedVersionHistory: [vNum],
                        deletedVersion: null,
                        deletedDate: null,
                        versionSnapshots: {
                            [vNum]: currentMap[itemId]
                        }
                    };
                }
            }

            const deletedIds = activeTvts[name].filter(x => !currentVersionIds.includes(x));
            for (let d of deletedIds) {
                const item = allTvts[name][d];
                item.deletedVersion = vNum;
                item.deletedDate = dateLookup[vNum] ? dateLookup[vNum].published : '';
                
                // Also update history and last modified to include the deletion event
                item.lastModifiedVersion = vNum;
                item.lastModifiedDate = item.deletedDate;
                if (!item.modifiedVersionHistory.includes(vNum)) {
                    item.modifiedVersionHistory.push(vNum);
                }
                item.versionSnapshots[vNum] = { deleted: true, name: item.name };
            }

            activeTvts[name] = currentVersionIds;
        }
        
        statsData.push({
            version: vNum,
            name: vName,
            date: dateLookup[vNum] ? dateLookup[vNum].published : 'Unknown Date',
            tagsCount: (vData.tag || []).length,
            variablesCount: (vData.variable || []).length,
            triggersCount: (vData.trigger || []).length
        });
        
        // The relationship logic was moved to process all versions.
    }

    const processed = {
        containerId: currentContainer.containerId,
        historyStats: statsData,
        allTvts: allTvts,
        latestTags: Object.values(latestTags),
        latestVariables: Object.values(latestVariables),
        latestTriggers: Object.values(latestTriggers)
    };

    await dbPut('processed', processed);
}

async function loadProcessedData() {
    const data = await dbGet('processed', currentContainer.containerId);
    const parsedData = await dbGet('parsedDates', currentContainer.containerId);
    
    if (!data && !parsedData) {
        document.getElementById('history-empty').classList.remove('hidden');
        document.getElementById('history-table-container').classList.add('hidden');
        return;
    }

    document.getElementById('history-empty').classList.add('hidden');
    document.getElementById('history-table-container').classList.remove('hidden');

    const historyStats = data ? data.historyStats : [];
    const parsedDates = parsedData ? parsedData.dates : [];

    renderHistoryTable(historyStats, parsedDates);
    
    if (data) {
        data.parsedDates = parsedDates; // Add parsedDates to data for chart rendering
        renderTagsTable(Object.values(data.allTvts.tag), data.latestTags);
        renderVariablesTable(Object.values(data.allTvts.variable), data.latestVariables);
        renderTriggersTable(Object.values(data.allTvts.trigger), data.latestTriggers);
        renderStats(data);
    }
}

function renderHistoryTable(historyStats, parsedDates) {
    const tbody = document.querySelector('#history-table tbody');
    tbody.innerHTML = '';
    
    // Create a lookup for API stats
    const statsLookup = {};
    historyStats.forEach(s => {
        statsLookup[s.version] = s;
    });

    // Create a list of all known versions from both sources
    const allVersionSet = new Set();
    parsedDates.forEach(d => allVersionSet.add(d.Version.toString()));
    historyStats.forEach(s => allVersionSet.add(s.version.toString()));
    
    // Sort descending
    const sortedVersions = Array.from(allVersionSet).sort((a, b) => parseInt(b) - parseInt(a));

    const parsedLookup = {};
    parsedDates.forEach(d => {
        parsedLookup[d.Version.toString()] = d;
    });

    sortedVersions.forEach(vNum => {
        const s = statsLookup[vNum];
        const p = parsedLookup[vNum];
        
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${vNum}</td>
            <td>${(p ? p.Name : '') || (s ? s.name : '')}</td>
            <td>${p ? p.Created_Date : '?'}</td>
            <td>${p ? p.Published_Date : '?'}</td>
            <td>${p ? p.Author : '?'}</td>
            <td>${s ? s.tagsCount : '??'}</td>
            <td>${s ? s.variablesCount : '??'}</td>
            <td>${s ? s.triggersCount : '??'}</td>
        `;
        tbody.appendChild(tr);
    });
}

function renderTagsTable(allTags, latestTags) {
    const tbody = document.querySelector('#tags-table tbody');
    tbody.innerHTML = '';
    
    const latestLookup = {};
    latestTags.forEach(lt => latestLookup[lt.id] = lt);

    const sorted = allTags.sort((a, b) => parseInt(a.id) - parseInt(b.id));

    sorted.forEach(t => {
        const rels = latestLookup[t.id];
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${t.id}</td>
            <td>${t.name}</td>
            <td><span style="padding: 4px 8px; border-radius: 4px; background: rgba(255,255,255,0.1); font-size: 0.85rem;">${t.type}</span></td>
            <td>${rels ? `[${rels.firingTriggers.map(x=>x.id).join(', ')}] (${rels.firingTriggers.length})` : '-'}</td>
            <td>${rels ? `[${rels.blockingTriggers.map(x=>x.id).join(', ')}] (${rels.blockingTriggers.length})` : '-'}</td>
            <td>${rels ? `[${rels.variables.map(x=>x.id).join(', ')}]` : '-'}</td>
            <td>v${t.createdVersion || '?'} ${t.createdDate ? '<br><small>'+t.createdDate+'</small>' : ''}</td>
            <td>v${t.lastModifiedVersion || '?'} ${t.lastModifiedDate ? '<br><small>'+t.lastModifiedDate+'</small>' : ''}</td>
            <td>[${(t.modifiedVersionHistory || []).join(', ')}]</td>
            <td>${t.deletedVersion ? 'v'+t.deletedVersion + '<br><small>'+t.deletedDate+'</small>' : '-'}</td>
        `;
        tr.style.cursor = 'pointer';
        tr.onclick = () => openComponentPanel('tag', t);
        tbody.appendChild(tr);
    });
}

function renderVariablesTable(allVariables, latestVariables) {
    const tbody = document.querySelector('#variables-table tbody');
    tbody.innerHTML = '';

    const latestLookup = {};
    latestVariables.forEach(lv => latestLookup[lv.id] = lv);

    const sorted = allVariables.sort((a, b) => parseInt(a.id) - parseInt(b.id));

    sorted.forEach(v => {
        const rels = latestLookup[v.id];
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${v.id}</td>
            <td>${v.name}</td>
            <td><span style="padding: 4px 8px; border-radius: 4px; background: rgba(255,255,255,0.1); font-size: 0.85rem;">${v.type}</span></td>
            <td>${rels ? `[${rels.usedByTags.map(x=>x.id).join(', ')}] (${rels.usedByTags.length})` : '-'}</td>
            <td>${rels ? `[${rels.usedByTriggers.map(x=>x.id).join(', ')}] (${rels.usedByTriggers.length})` : '-'}</td>
            <td>${rels ? `[${rels.usedByVariables.map(x=>x.id).join(', ')}] (${rels.usedByVariables.length})` : '-'}</td>
            <td>${rels ? `[${rels.usesVariables.map(x=>x.id).join(', ')}] (${rels.usesVariables.length})` : '-'}</td>
            <td>v${v.createdVersion || '?'} ${v.createdDate ? '<br><small>'+v.createdDate+'</small>' : ''}</td>
            <td>v${v.lastModifiedVersion || '?'} ${v.lastModifiedDate ? '<br><small>'+v.lastModifiedDate+'</small>' : ''}</td>
            <td>[${(v.modifiedVersionHistory || []).join(', ')}]</td>
            <td>${v.deletedVersion ? 'v'+v.deletedVersion + '<br><small>'+v.deletedDate+'</small>' : '-'}</td>
        `;
        tr.style.cursor = 'pointer';
        tr.onclick = () => openComponentPanel('variable', v);
        tbody.appendChild(tr);
    });
}

function renderTriggersTable(allTriggers, latestTriggers) {
    const tbody = document.querySelector('#triggers-table tbody');
    tbody.innerHTML = '';

    const latestLookup = {};
    latestTriggers.forEach(lt => latestLookup[lt.id] = lt);

    const sorted = allTriggers.sort((a, b) => parseInt(a.id) - parseInt(b.id));

    sorted.forEach(t => {
        const rels = latestLookup[t.id];
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${t.id}</td>
            <td>${t.name}</td>
            <td><span style="padding: 4px 8px; border-radius: 4px; background: rgba(255,255,255,0.1); font-size: 0.85rem;">${t.type}</span></td>
            <td>${rels ? `[${rels.firesTags.map(x=>x.id).join(', ')}] (${rels.firesTags.length})` : '-'}</td>
            <td>${rels ? `[${rels.blocksTags.map(x=>x.id).join(', ')}] (${rels.blocksTags.length})` : '-'}</td>
            <td>${rels ? `[${rels.variables.map(x=>x.id).join(', ')}]` : '-'}</td>
            <td>v${t.createdVersion || '?'} ${t.createdDate ? '<br><small>'+t.createdDate+'</small>' : ''}</td>
            <td>v${t.lastModifiedVersion || '?'} ${t.lastModifiedDate ? '<br><small>'+t.lastModifiedDate+'</small>' : ''}</td>
            <td>[${(t.modifiedVersionHistory || []).join(', ')}]</td>
            <td>${t.deletedVersion ? 'v'+t.deletedVersion + '<br><small>'+t.deletedDate+'</small>' : '-'}</td>
        `;
        tr.style.cursor = 'pointer';
        tr.onclick = () => openComponentPanel('trigger', t);
        tbody.appendChild(tr);
    });
}

function renderStats(data) {
    const tbody = document.querySelector('#stats-table tbody');
    tbody.innerHTML = '';
    
    let utilizedTags = data.latestTags.filter(t => t.firingTriggers.length > 0).length;
    let utilizedVariables = data.latestVariables.filter(v => (v.usedByTags.length + v.usedByTriggers.length + v.usedByVariables.length) > 0).length;
    let utilizedTriggers = data.latestTriggers.filter(t => t.firesTags.length > 0 || t.blocksTags.length > 0).length;

    const statsRow = (name, total, utilized) => `
        <tr>
            <td><strong>${name}</strong></td>
            <td>${total}</td>
            <td>${utilized}</td>
            <td>${total > 0 ? ((utilized/total)*100).toFixed(1) + '%' : '0%'}</td>
        </tr>
    `;

    tbody.innerHTML += statsRow('Tags', data.latestTags.length, utilizedTags);
    tbody.innerHTML += statsRow('Variables', data.latestVariables.length, utilizedVariables);
    tbody.innerHTML += statsRow('Triggers', data.latestTriggers.length, utilizedTriggers);

    // Chart
    currentChartData = data;
    renderChart();
}

function renderChart() {
    if (!currentChartData) return;
    const data = currentChartData;
    
    const parsedDates = data.parsedDates || [];
    const dateLookup = {};
    parsedDates.forEach(d => {
        dateLookup[d.Version] = d.Published_Date;
    });
    
    const ctx = document.getElementById('statsChart').getContext('2d');
    if (currentChart) {
        currentChart.destroy();
    }
    
    const sortedStats = [...data.historyStats].sort((a,b) => parseInt(a.version) - parseInt(b.version));
    
    const labels = sortedStats.map(s => 'v' + s.version);
    const tagsData = sortedStats.map(s => s.tagsCount);
    const variablesData = sortedStats.map(s => s.variablesCount);
    const triggersData = sortedStats.map(s => s.triggersCount);
    
    const datasets = [
        { label: 'Tags', data: tagsData, borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.1)', fill: true, tension: 0.4 },
        { label: 'Variables', data: variablesData, borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.1)', fill: true, tension: 0.4 },
        { label: 'Triggers', data: triggersData, borderColor: '#f59e0b', backgroundColor: 'rgba(245, 158, 11, 0.1)', fill: true, tension: 0.4 }
    ];
    
    currentChart = new Chart(ctx, {
        type: 'line',
        data: { labels: labels, datasets: datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false,
            },
            plugins: {
                tooltip: {
                    enabled: true,
                    position: 'nearest',
                    callbacks: {
                        afterTitle: function(context) {
                            if (context && context.length > 0) {
                                const idx = context[0].dataIndex;
                                const s = sortedStats[idx];
                                let dateVal = s.date;
                                if (!dateVal || dateVal === 'Unknown Date') {
                                    dateVal = dateLookup[s.version] || 'Unknown Date';
                                }
                                return dateVal !== 'Unknown Date' ? `Published: ${dateVal}` : 'Published: Unknown Date';
                            }
                            return '';
                        }
                    }
                }
            },
            scales: {
                y: { beginAtZero: true },
                x: { grid: { display: false } }
            }
        }
    });
}

// SIDE PANEL LOGIC
let currentPanelComponent = null;
let panelAccordionState = {
    basic: true,
    relationships: true,
    api: true
};

function openComponentPanel(type, component) {
    currentPanelComponent = component;
    panelAccordionState = {
        basic: true,
        relationships: true,
        api: true
    };
    document.getElementById('component-side-panel').classList.add('open');
    document.getElementById('panel-title').textContent = component.name;
    document.getElementById('panel-subtitle').textContent = `Type: ${type.toUpperCase()} | ID: ${component.id}`;

    const versionsDiv = document.getElementById('panel-versions');
    versionsDiv.innerHTML = '';

    // Sort descending
    const history = [...(component.modifiedVersionHistory || [])].sort((a,b) => parseInt(b) - parseInt(a));

    if (history.length === 0) {
        versionsDiv.innerHTML = '<span style="color: var(--text-muted); font-size: 0.85rem;">No history available</span>';
        document.getElementById('panel-details').innerHTML = '';
        return;
    }

    history.forEach(v => {
        const pill = document.createElement('div');
        pill.className = 'version-pill';
        pill.textContent = `v${v}`;
        pill.onclick = () => renderPanelVersion(type, component, v, pill);
        versionsDiv.appendChild(pill);
    });

    // Automatically select the latest version
    const firstPill = versionsDiv.firstElementChild;
    if (firstPill) {
        renderPanelVersion(type, component, history[0], firstPill);
    }
}

function toggleAccordion(el, key) {
    const parent = el.parentElement;
    const isOpen = parent.classList.toggle('open');
    if (key) {
        panelAccordionState[key] = isOpen;
    }
}

function renderPanelVersion(type, component, versionId, pillElement) {
    // Update active pill
    document.querySelectorAll('.version-pill').forEach(p => p.classList.remove('active'));
    if (pillElement) pillElement.classList.add('active');

    const detailsDiv = document.getElementById('panel-details');
    const snap = component.versionSnapshots ? component.versionSnapshots[versionId] : null;

    if (!snap) {
        detailsDiv.innerHTML = '<p>Snapshot data missing.</p>';
        return;
    }

    if (snap.deleted) {
        detailsDiv.innerHTML = `
            <div style="padding: 20px; background: rgba(239, 68, 68, 0.1); border: 1px solid #ef4444; border-radius: 8px; color: #fca5a5;">
                <h4 style="margin: 0 0 8px 0;">Component Deleted</h4>
                <p style="margin: 0; font-size: 0.9rem;">This component was deleted in version ${versionId}.</p>
            </div>
        `;
        return;
    }

    let relHTML = '';
    const renderRelList = (title, list) => {
        if (!list || list.length === 0) return '';
        const items = list.map(item => `<li><span style="color: var(--text-muted);">[${item.id}]</span> ${item.name}</li>`).join('');
        return `
            <div style="margin-bottom: 12px;">
                <strong style="font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted);">${title} (${list.length})</strong>
                <ul style="list-style: none; padding: 0; margin: 8px 0 0 0; font-size: 0.9rem; line-height: 1.5;">
                    ${items}
                </ul>
            </div>
        `;
    };

    if (type === 'tag') {
        relHTML += renderRelList('Firing Triggers', snap.firingTriggers);
        relHTML += renderRelList('Blocking Triggers', snap.blockingTriggers);
        relHTML += renderRelList('Variables', snap.variables);
    } else if (type === 'trigger') {
        relHTML += renderRelList('Fires Tags', snap.firesTags);
        relHTML += renderRelList('Blocks Tags', snap.blocksTags);
        relHTML += renderRelList('Variables', snap.variables);
    } else if (type === 'variable') {
        relHTML += renderRelList('Used By Tags', snap.usedByTags);
        relHTML += renderRelList('Used By Triggers', snap.usedByTriggers);
        relHTML += renderRelList('Used By Variables', snap.usedByVariables);
        relHTML += renderRelList('Uses Variables', snap.usesVariables);
    }

    if (!relHTML) {
        relHTML = '<p style="color: var(--text-muted); font-size: 0.9rem; margin: 0;">No relationships found.</p>';
    }

    const apiJSON = snap.apiContent ? JSON.stringify(snap.apiContent, null, 2) : '{}';

    detailsDiv.innerHTML = `
        <div class="accordion ${panelAccordionState.basic ? 'open' : ''}">
            <div class="accordion-header" onclick="toggleAccordion(this, 'basic')">
                <span>Basic Info</span>
                <span>▼</span>
            </div>
            <div class="accordion-content">
                <div class="info-grid">
                    <div class="info-label">Name</div>
                    <div>${snap.name}</div>
                    <div class="info-label">Type</div>
                    <div>${snap.type}</div>
                    <div class="info-label">ID</div>
                    <div>${snap.id}</div>
                </div>
            </div>
        </div>

        <div class="accordion ${panelAccordionState.relationships ? 'open' : ''}">
            <div class="accordion-header" onclick="toggleAccordion(this, 'relationships')">
                <span>Relationships</span>
                <span>▼</span>
            </div>
            <div class="accordion-content">
                ${relHTML}
            </div>
        </div>

        <div class="accordion ${panelAccordionState.api ? 'open' : ''}">
            <div class="accordion-header" onclick="toggleAccordion(this, 'api')">
                <span>API JSON</span>
                <span>▼</span>
            </div>
            <div class="accordion-content">
                <pre class="json-view">${apiJSON}</pre>
            </div>
        </div>
    `;
}
