// Table reference points
var tableStartRow = 1;
var tableStartColumn = 1;

// AXA Main Container 
// accounts/21375912/containers/772558

// PPP Main container - GTM-WDP25HS
// accounts/21375912/containers/8118921

// PPP Healthcare (Zone) Container - GTM-W6TK9NX
// accounts/21375912/containers/9937556

// TODO - Make these values something the user defines in a config sheet. Somehow...
var accountPath = "accounts/21375912";
//var containerPath = "accounts/21375912/containers/772558";
var containerPath = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Config").getRange("B3").getValue();
var defaultWorkspacePath = "";

// Objects for easy key/value lookups
var allTags = {};
var allTriggers = {};
var allVariables = {};
var allFiringTriggers = {};
var allBlockingTriggers = {};
var allFolders = {};

// Ownership data read from "Tags - Ownership" tab
var ownershipData = {};

// For variable references
var variableIdsByName = {};

// Lists for table data
var allTagsList = [];
var allTagsExpandedTriggersList = []
var allTriggersList = [];
var allVariablesList = [];
var allTriggerCondsList = [];
var allFoldersList = [];

// Lookups for type names
var variableTypeLookup = {
    "k": "1st Party Cookie",
    "aev": "Auto-Event Variable",
    "c": "Constant String",
    "ctv": "Container Version Number",
    "e": "Custom Event",
    "jsm": "Custom JavaScript",
    "v": "Data Layer Variable",
    "dbg": "Debug Mode",
    "d": "DOM Element",
    "f": "HTTP Referrer",
    "j": "JavaScript Variable",
    "smm": "Lookup Table",
    "r": "Random Number",
    "u": "URL",
    "remm": "Regex Table",
    "gas": "Google Analytics Settings",
    "uv": "Undefined JS"
}

var tagTypeLookup = {
    "html": "Custom HTML Tag",
    "img": "Custom Image Tag",
    "lcl": "Link Click Listener",
    "fsl": "Form Submit Listener",
    "cl": "Click Listener",
    "tl": "Timer Listener",
    "jel": "JavaScript Error Listener",
    "hl": "History Listener",
    "flc": "Floodlight Counter",
    "fls": "Floodlight Sales",
    "mpm": "Mediaplex - IFRAME MCT Tag",
    "mpr": "Mediaplex - Standard IMG ROI Tag",
    "tc": "Turn Conversion Tracking",
    "asp": "AdRoll Smart Pixel",
    "sp": "Google Ads Remarketing",
    "tdc": "Turn Data Collection",
    "awct-link": "Google Ads Conversion Tracking",
    "ms": "Marin Software",
    "_ta": "AdAdvisor",
    "bzi": "LinkedIn",
    "m6d": "Dstillery Universal Pixel",
    "vdc": "VisualDNA Conversion Tag",
    "ua": "Universal Analytics",
    "ga-tag": "Classic Google Analytics",
    "cts": "ClickTale Standard",
    "csm": "comScore Unified Digital Measurement",
    "awct": "Google Ads Conversion Tracking",
    "mobile-sp": "Google Ads Remarketing",
    "mobile-flc": "Floodlight Counter",
    "mobile-fls": "Floodlight Sales",
    "_fc": "Function Call",
    "mobile-ua": "Universal Analytics",
    "mobile-img": "Custom Image Tag",
    "tdsc": "TradeDoubler Sale Conversion",
    "baut": "Bing Ads Universal Tracking",
    "awc": "AWIN Conversion",
    "opt": "Optimize",
    "gclidw": "Conversion Linker",
    "awj": "AWIN Journey",
    "gaawc": "GA4 Configuration",
    "gaawe": "GA4 Event"
}

function getGtmDataClick() {

    // Only get data from the Default Workspace
    var workspaces = TagManager.Accounts.Containers.Workspaces.list(containerPath);
    for (var i = 0; i < workspaces.workspace.length; i++) {
        var workspace = workspaces.workspace[i];
        if (workspace.name && workspace.name === "Default Workspace") {
            defaultWorkspacePath = workspace.path;
            break;
        }
    }

    // Read Ownership data which is manually updated by user.
    ownershipData = getOwnershipData();

    var apiTags = TagManager.Accounts.Containers.Workspaces.Tags.list(defaultWorkspacePath).tag;
    var apiTriggers = TagManager.Accounts.Containers.Workspaces.Triggers.list(defaultWorkspacePath).trigger;
    var apiVariables = TagManager.Accounts.Containers.Workspaces.Variables.list(defaultWorkspacePath).variable;
    var apiFolders = TagManager.Accounts.Containers.Workspaces.Folders.list(defaultWorkspacePath).folder;

    // Build Folders
    for (var i = 0; i < apiFolders.length; i++) {
        var apiFolder = apiFolders[i];

        var folder = {
            'ID': apiFolder.folderId,
            'Name': apiFolder.name,
            'Tags': [],
            'Variables': [],
            'Triggers': []
        }

        allFolders[apiFolder.folderId] = folder;
    }

    // Build Variables
    for (var i = 0; i < apiVariables.length; i++) {
        var apiVariable = apiVariables[i];

        var variable = {
            'ID': apiVariable.variableId,
            'Name': apiVariable.name,
            'Type': variableTypeLookup[apiVariable.type] ? variableTypeLookup[apiVariable.type] : apiVariable.type,
            'Folder': 'Unfiled Items',
            'Tags': [],
            'TagsCount': 0,
            'Triggers': [],
            'TriggersCount': 0,
            'UsesVariables': [],
            'UsedByVariables': [],
            'UsedByVariablesCount': 0
        }

        // Add Folder information if variable is in a folder.
        if (apiVariable.parentFolderId) {
            variable.Folder = allFolders[apiVariable.parentFolderId].Name
            allFolders[apiVariable.parentFolderId].Variables.push(apiVariable.variableId);
        }

        allVariables[apiVariable.variableId] = variable;
        variableIdsByName[apiVariable.name] = apiVariable.variableId;
    }

    // Get Variable References for Variables (can only perform once all varables are known)
    for (var i = 0; i < apiVariables.length; i++) {
        var apiVariable = apiVariables[i];
        var references = getVariableReferences(apiVariable);

        for (var x = 0; x < references.length; x++) {
            allVariables[references[x]]['UsedByVariables'].push(apiVariable.variableId);
            allVariables[references[x]]['UsedByVariablesCount']++;
        }

        allVariables[apiVariable.variableId]['UsesVariables'] = references;
    }

    // Build Tags
    for (var i = 0; i < apiTags.length; i++) {
        var apiTag = apiTags[i];

        var tag = {
            'ID': apiTag.tagId,
            'Name': apiTag.name,
            'Type': tagTypeLookup[apiTag.type] ? tagTypeLookup[apiTag.type] : apiTag.type,
            'Folder': 'Unfiled Items',
            'FiringTriggerId': apiTag.firingTriggerId || [],
            'FiringTriggerCount': (apiTag.firingTriggerId && apiTag.firingTriggerId.length) || 0,
            'BlockingTriggerId': apiTag.blockingTriggerId || [],
            'BlockingTriggerCount': (apiTag.blockingTriggerId && apiTag.blockingTriggerId.length) || 0,
            'Variables': [],
            'Owner': ownershipData[apiTag.tagId] ? ownershipData[apiTag.tagId]["owner"] : "Unknown",
            'Contact': ownershipData[apiTag.tagId] ? ownershipData[apiTag.tagId]["contact"] : "No Contact",
            'Content': JSON.stringify(apiTag.parameter)
        }

        // Add Folder information if tag is in a folder.
        if (apiTag.parentFolderId) {
            tag.Folder = allFolders[apiTag.parentFolderId].Name;
            allFolders[apiTag.parentFolderId].Tags.push(apiTag.tagId);
        }

        // Get Variable References
        var variableRefs = getVariableReferences(apiTag);
        for (var x = 0; x < variableRefs.length; x++) {
            allVariables[variableRefs[x]]['Tags'].push(apiTag.tagId);
            allVariables[variableRefs[x]]['TagsCount']++;
        }
        tag['Variables'] = variableRefs;

        allVariables[apiVariable.variableId]['UsesVariables'] = references;
        allTags[apiTag.tagId] = tag;
        allTagsList.push(tag);
    }

    // Build Triggers
    for (var i = 0; i < apiTriggers.length; i++) {
        var apiTrigger = apiTriggers[i];

        var trigger = {
            'ID': apiTrigger.triggerId,
            'Name': apiTrigger.name,
            'Type': apiTrigger.type,
            'Rules': getTriggerRulesAsText(apiTrigger),
            'Folder': 'Unfiled Items',
            'FiringTags': [],
            'FiringTagsCount': 0,
            'BlockingTags': [],
            'BlockingTagsCount': 0,
            'Variables': [],
            'API-Content': JSON.stringify(apiTrigger)
        }

        // Add Folder information if trigger is in a folder.
        if (apiTrigger.parentFolderId) {
            trigger.Folder = allFolders[apiTrigger.parentFolderId].Name
            allFolders[apiTrigger.parentFolderId].Triggers.push(apiTrigger.triggerId);
        }

        // Combine filter arrays
        var conditions = apiTrigger.filter || [];
        conditions.concat(apiTrigger.customEventFilter || []);

        // Get Variable References
        var variableRefs = getVariableReferences(apiTrigger);
        for (var x = 0; x < variableRefs.length; x++) {
            allVariables[variableRefs[x]]['Triggers'].push(apiTrigger.triggerId);
            allVariables[variableRefs[x]]['TriggersCount']++;
        }
        trigger['Variables'] = variableRefs;

        // Add Trigger Conditions to list  
        for (var x = 0; x < conditions.length; x++) {
            var triggerCond = {
                'ID': apiTrigger.triggerId + "_" + x,
                'TriggerID': apiTrigger.triggerId,
                'TriggerName': apiTrigger.name,
                'TriggerType': apiTrigger.type,
                'Condition': JSON.stringify(conditions[x]) // TODO - Output trigger conditions in a more readable format.
            }

            allTriggerCondsList.push(triggerCond);
        }

        allTriggers[apiTrigger.triggerId] = trigger;
        allTriggersList.push(trigger);
    }

    // All Variables and Folder references are set, so we can create the lists now
    for (var f in allFolders) {
        allFoldersList.push(allFolders[f]);
    }
    for (var v in allVariables) {
        allVariablesList.push(allVariables[v]);
    }

    // Create another table which lists each tag/trigger pairing on a separate row. Tags expanded.
    for (var i = 0; i < apiTags.length; i++) {
        var apiTag = apiTags[i];
        var firingTriggers = apiTag.firingTriggerId || [];
        var blockingTriggers = apiTag.blockingTriggerId || [];

        for (var x = 0; x < firingTriggers.length; x++) {
            var tagExpanded = {
                'ID': apiTag.tagId,
                'Name': apiTag.name,
                'Type': tagTypeLookup[apiTag.type] ? tagTypeLookup[apiTag.type] : apiTag.type,
                'Owner': ownershipData[apiTag.tagId] ? ownershipData[apiTag.tagId]["owner"] : "Unknown",
                'FiringTriggerId': firingTriggers[x],
                'FiringTriggerName': allTriggers[firingTriggers[x]] ? allTriggers[firingTriggers[x]].Name : "All Pages",
                'FiringTriggerType': allTriggers[firingTriggers[x]] ? allTriggers[firingTriggers[x]].Type : "Page View",
                'FiringTriggerRules': allTriggers[firingTriggers[x]] ? allTriggers[firingTriggers[x]].Rules : "[]"
            }
            allTagsExpandedTriggersList.push(tagExpanded);
            allTriggers[firingTriggers[x]] &&
                allTriggers[firingTriggers[x]]['FiringTags'].push(apiTag.tagId) &&
                allTriggers[firingTriggers[x]]['FiringTagsCount']++;
        }

        for (var x = 0; x < blockingTriggers.length; x++) {
            var tagExpanded = {
                'ID': apiTag.tagId,
                'Name': apiTag.name,
                'Type': tagTypeLookup[apiTag.type] ? tagTypeLookup[apiTag.type] : apiTag.type,
                'Owner': ownershipData[apiTag.tagId] ? ownershipData[apiTag.tagId]["owner"] : "Unknown",
                'BlockingTriggerId': blockingTriggers[x],
                'BlockingTriggerName': allTriggers[blockingTriggers[x]] ? allTriggers[blockingTriggers[x]].Name : "All Pages",
                'BlockingTriggerType': allTriggers[blockingTriggers[x]] ? allTriggers[blockingTriggers[x]].Type : "Page View",
                'BlockingTriggerRules': allTriggers[blockingTriggers[x]] ? allTriggers[blockingTriggers[x]].Rules : "[]"
            }
            allTagsExpandedTriggersList.push(tagExpanded);
            allTriggers[blockingTriggers[x]] &&
                allTriggers[blockingTriggers[x]]['BlockingTags'].push(apiTag.tagId) &&
                allTriggers[blockingTriggers[x]]['BlockingTagsCount']++;
        }
    }

    // Create some stats variables.
    var utilisedTags = 0;
    for (var tag in allTags) {
        if (allTags[tag].FiringTriggerId.length > 0) {
            utilisedTags++;
        }
    }

    var utilisedTriggers = 0;
    for (var trigger in allTriggers) {
        if ((allTriggers[trigger].FiringTags.length + allTriggers[trigger].BlockingTags.length) > 0) {
            utilisedTriggers++;
        }
    }

    var utilisedVariables = 0;
    for (var v in allVariables) {
        var variable = allVariables[v];
        if ((variable.Tags.length + variable.Triggers.length + variable.UsedByVariables.length) > 0) {
            utilisedVariables++;
        }
    }

    // Create a 2D array manually for the stats page.
    var statsData = [
        ['Container Object', 'Count', 'Utilised Count', 'Utilised %'],
        ['Tags', allTagsList.length, utilisedTags, ((utilisedTags * 1.0 / allTagsList.length) * 100).toPrecision(3) + '%'],
        ['Triggers', allTriggersList.length, utilisedTriggers, ((utilisedTriggers * 1.0 / allTriggersList.length) * 100).toPrecision(3) + '%'],
        ['Variables', allVariablesList.length, utilisedVariables, ((utilisedVariables * 1.0 / allVariablesList.length) * 100).toPrecision(3) + '%']
    ];

    // Standardise object arrays
    var stdAllTagsList = standardiseObjectArray(allTagsList);
    var stdAllVariablesList = standardiseObjectArray(allVariablesList);
    var stdAllTriggerList = standardiseObjectArray(allTriggersList);
    var stdAllTriggerCondsList = standardiseObjectArray(allTriggerCondsList);
    var stdAllTagsExpandedTriggersList = standardiseObjectArray(allTagsExpandedTriggersList);

    // Convert to table ranges
    var tagsTableData = objToRangeValues(stdAllTagsList);
    var tagsExpandedTableData = objToRangeValues(stdAllTagsExpandedTriggersList);
    var triggersTableData = objToRangeValues(stdAllTriggerList);
    var triggerCondsTableData = objToRangeValues(stdAllTriggerCondsList);
    var variablesTableData = objToRangeValues(stdAllVariablesList);
    var foldersTableData = objToRangeValues(allFoldersList);

    // Print data to relevant sheet
    printToTable(tagsTableData, 'Tags');
    printToTable(tagsExpandedTableData, 'Tags - Expanded Triggers');
    printToTable(triggersTableData, 'Triggers');
    printToTable(triggerCondsTableData, 'Trigger Conditions');
    printToTable(variablesTableData, 'Variables');
    printToTable(foldersTableData, 'Folders');
    printToTable(statsData, 'Statistics');
}

function printToTable(tableData, sheetName) {

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);

    // Clear table first
    var lastRow = sheet.getLastRow();
    var lastColumn = sheet.getLastColumn();
    var currentRange = sheet.getRange(tableStartRow, tableStartColumn, lastRow - tableStartRow + 1, lastColumn - tableStartColumn + 1);
    currentRange.clearContent();

    // Get new data dimensions
    var tableDataRowCount = tableData.length;
    var tableDataColumnCount = tableData[0].length
    var tableRange = sheet.getRange(tableStartRow, tableStartColumn, tableDataRowCount, tableDataColumnCount);

    tableRange.setValues(tableData);
}

// Finds all {{variables}} in entire object
function getVariableReferences(obj) {

    var varRefs = {};
    var flattenObj = JSON.stringify(obj);

    var regex = /{{(.*?)(?=)}}/g;
    var matches = [];
    while ((match = regex.exec(flattenObj)) != null) {
        matches.push(match[1]);
    }

    for (var i = 0; i < matches.length; i++) {
        var m = matches[i];
        if (variableIdsByName[m]) {
            varRefs[variableIdsByName[m]] = '';
        }
    }

    var result = Object.keys(varRefs);
    return result;
}


function getOwnershipData() {

    var result = {};

    var ownershipTableData = readFromTable("Tags - Ownership");
    for (var r = 0; r < ownershipTableData.length; r++) {
        var row = ownershipTableData[r];

        // Parse table data
        var tagId = row[0];
        var owner = row[3];
        var contact = row[4];

        result[tagId] = {
            "owner": owner,
            "contact": contact
        };

    }

    return result;
}

// Converts the raw trigger "filter" value into a readble description of the trigger
function getTriggerRulesAsText(trigger) {

    var result = "";
    var rulesText = [];

    if (trigger.type == "elementVisibility") {

        var value = trigger.parameter[0].value

        rulesText.push("Element '" + value + "' is visible");
    }

    if (trigger.customEventFilter) {
        var ruleType = trigger.customEventFilter[0].type;
        var parameters = trigger.customEventFilter[0].parameter;
        var field = parameters[0]["value"];
        var value = "'" + parameters[1]["value"] + "'";

        rulesText.push([field, ruleType, value].join(" "));
    }

    if (trigger.filter) {

        var triggerRules = trigger.filter

        for (var t = 0; t < triggerRules.length; t++) {

            var rule = triggerRules[t];
            var ruleType = rule["type"];
            var parameters = rule["parameter"];

            if (parameters.length > 2) {
                for (var p = 2; p < parameters.length; p++) {

                    var parameter = parameters[p];

                    if (parameter["key"] == "negate") {
                        ruleType = "DOES NOT " + ruleType;
                    } else {
                        ruleType = ruleType + "(" + parameter['key'] + ")";
                    }
                }
            }

            var field = parameters[0]["value"];
            var value = "'" + parameters[1]["value"] + "'";

            rulesText.push([field, ruleType, value].join(" "));
        }
    }

    var result = "[" + rulesText.join(", ") + "]";

    return result;
}

//// Helper Functions ///////////////////////////////////////

// https://gist.github.com/penguinboy/762197
var flattenObject = function (ob) {
    var toReturn = {};
    for (var i in ob) {
        if (!ob.hasOwnProperty(i)) continue;
        if ((typeof ob[i]) == 'object') {
            var flatObject = flattenObject(ob[i]);
            for (var x in flatObject) {
                if (!flatObject.hasOwnProperty(x)) continue;
                toReturn[i + '.' + x] = flatObject[x];
            }
        } else {
            toReturn[i] = ob[i];
        }
    }
    return toReturn;
};

// Modified from: https://stackoverflow.com/questions/8847766/how-to-convert-json-to-csv-format-and-store-in-a-variable
var objToRangeValues = function (obj) {
    var fields = Object.keys(obj[0])
    var replacer = function (key, value) { return value === null ? '' : value }
    var rangeValues = obj.map(function (row) {
        return fields.map(function (fieldName) {
            return (JSON.stringify(row[fieldName], replacer)).replace(/"/g, '');
        })
    })

    rangeValues.unshift(fields);

    return rangeValues;
}

// Takes an array of objects with different keys
// Then makes  is so all objects have the same keys
var standardiseObjectArray = function (dataArray) {

    var allKeys = {};

    // First loop - gather all unique keys
    for (var i = 0; i < dataArray.length; i++) {
        for (var key in dataArray[i]) {
            allKeys[key] = "";
        }
    }

    // Second loop - set all keys
    for (var i = 0; i < dataArray.length; i++) {
        for (var key in allKeys) {
            dataArray[i][key] = dataArray[i][key] === 0 ? 0 : dataArray[i][key] || "";
        }
    }

    return dataArray;
}
