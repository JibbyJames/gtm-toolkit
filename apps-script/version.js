// AXA Main Container 
// accounts/21375912/containers/772558

// PPP Main container - GTM-WDP25HS
// accounts/21375912/containers/8118921

// PPP Healthcare (Zone) Container - GTM-W6TK9NX
// accounts/21375912/containers/9937556

// TODO - Make these values something the user defines in a config sheet. Somehow...
//var containerPath = "accounts/21375912/containers/772558";
var containerPath = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Config").getRange("B3").getValue()

// All sheets will have same header row.
var tableStartColumn = 1;
var tableStartRow = 1;

// Chunk data for containers with a lot of versions, which need to be split into separate executions
var chunkSize = 60;
var chunkDataSheetName = "Timeline - Chunk Dump";
var chunkDataColumn = 2
var chunkLastVersionRow = 1;
var chunkAllTvtsRow = 2;
var chunkActiveTvtsRow = 3;
var chunkContainerStatsRow = 4;

// Writing chunk data into cells will exceed cell character limit
var cellCharLimit = 20000;

// Default value of 0 starts the chunk from the first version.
var lastVersionRan = 0;

// API Request Delay - Prevent GTM API Quota limit from being hit
var apiDelay = 4200;

// To reduce repeating code, we can loop through this object to collect tag/varaible/triggers (tvt)
var apiTvts = [{
    "apiName": "tag",
    "apiId": "tagId",
    "sheetName": "Timeline - Tags"
}, {
    "apiName": "variable",
    "apiId": "variableId",
    "sheetName": "Timeline - Variables"
}, {
    "apiName": "trigger",
    "apiId": "triggerId",
    "sheetName": "Timeline - Triggers"
}];

// Keep record of all tags/vars/triggers throughout container history.
var allTvts = { "tag": {}, "variable": {}, "trigger": {} };

// Maintain array of active tags/vars/triggers to quickly detect deletions.
var activeTvts = { "tag": [], "variable": [], "trigger": [] };

// Maintain misc stats for each container version
var containerStats = {}
var containerStatsSheetName = "Timeline - Container Stats";

var containerVersionDates = {};

function testFunction() {

    // https://tagmanager.google.com/api/accounts/21375912/containers/772558/versions

    var versions = TagManager.Accounts.Containers.Versions.get(containerPath);

    console.log("Stop here");

}

function getVersionDates() {

    // Set active sheet to "Timeline - GTM Container"
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Timeline - GTM Container");
    SpreadsheetApp.setActiveSheet(sheet);

    // Inform user to run script on GTM page.
    var url = "https://tagmanager.google.com/?authuser=2#/versions/" + containerPath + "/versions";
    var script = "function copyToClipboard(o){const e=document.createElement(\"textarea\");e.value=o,document.body.appendChild(e),e.select(),document.execCommand(\"copy\"),document.body.removeChild(e)}for(var webRows=$(\".gtm-table--hide-empty tr\"),allRows=[],x=1;x<webRows.length;x++){for(var row=[],webColumns=$(webRows[x]).find(\"td\"),i=0;i<webColumns.length-1;i++)row.push(webColumns[i].innerText);allRows.push(row.join(\"\\t\"))}copyToClipboard(allRows.join(\"\\n\")),alert(\"Copied \"+allRows.length+\" rows to clipboard.\");";

    var status = "To retrive the created/modified dates of the container versions, visit the following page: \n\n" + url + "\n\n Click the button to view all rows, then run the following script in the Console: \n\n" + script + "\n\n Paste the clipboard into cell A2";

    statusMessage(status);
}

function getVersionDataClick() {

    var latestVersionNum = Number(TagManager.Accounts.Containers.Version_headers.latest(containerPath).containerVersionId);

    // Build container version date lookup (assuming sheet data is there - validate first??)
    containerVersionDates = getContainerVersionDates();

    // First read chunk data, which will set lastVersionRan value
    readChunkDump();

    // Check if user wants to reset data if
    if (latestVersionNum == lastVersionRan) {

        var resetStatus = "The most recent container has already been included in the version history data."
        var resetQuestion = "Do you want to RESET the data and rebuild the version history? Click YES if so."

        if (statusMessage(resetStatus, resetQuestion)) {
            if (resetChunkDump()) {
                readChunkDump();
            } else {
                return;
            }
        } else {
            return;
        }
    }

    // Set the start number.
    var versionStartNum = (lastVersionRan > 0) ? lastVersionRan + 1 : 1;

    // Calculate last version to be run in current chunk
    var versionEndNum = lastVersionRan + chunkSize;

    // It may exceed latest version available, so check for this.
    versionEndNum = versionEndNum > latestVersionNum ? latestVersionNum : versionEndNum;

    // Show UI status message with chunk info, estimated completion time, etc.
    if (showStartMessage(versionStartNum, versionEndNum, latestVersionNum)) {

        // Start timer
        var startTime = new Date();

        // Run through api requests
        getVersionData(versionStartNum, versionEndNum, latestVersionNum);

        // Update sheets    
        printContainerVersionData();
        printContainerStatsData();

        // Update the chunk dump sheet
        updateChunkDump(versionEndNum);

        // End timer
        var endTime = new Date();
        var elapsedTimeMins = millisToMinutes(endTime - startTime);

        // Show final status message to user
        showEndMessage(versionStartNum, versionEndNum, latestVersionNum, elapsedTimeMins);

    }

}

function showEndMessage(versionStartNum, versionEndNum, latestVersionNumber, elapsedTimeMins) {

    var status = "";

    var numberOfRemainingVersions = latestVersionNumber - versionEndNum;
    var numberOfExecutionsRemaining = Math.ceil(numberOfRemainingVersions / chunkSize);

    status = "Data for GTM Container Versions " + versionStartNum + "-" + versionEndNum + " completed in " + elapsedTimeMins + " minutes. "

    // Check if this is the final run required
    if (versionEndNum == latestVersionNumber) {
        status += "The full GTM Version History is now completed.";
    } else {
        status += "For a complete GTM Version History, you will need to run the script the following amount of times: " + numberOfExecutionsRemaining;
    }

    statusMessage(status);

}

function showStartMessage(versionStartNum, versionEndNum, latestVersionNumber) {

    var status = "";
    var question = "Do you want to proceed?";
    var response = true;

    var numberOfVersionsToRun = versionEndNum - versionStartNum + 1;
    var numberOfRemainingVersions = latestVersionNumber - versionEndNum;
    var numberOfExecutionsRemaining = Math.ceil(numberOfRemainingVersions / chunkSize);

    var runTimeApproxMins = millisToMinutes(numberOfVersionsToRun * apiDelay * 1.1);

    // If version num is 1 then this is first run
    if (versionStartNum == 1) {

        // If latestVersion == versionEnd then no chunks are required
        if (versionEndNum == latestVersionNumber) {

            status = "About to fetch data for all " + latestVersionNumber + " GTM container versions.\r\n\r\n"
                + "This will take approximately " + runTimeApproxMins + " minutes to complete, due to GTM API request limits.";

        } else {

            status = "About to fetch data for " + numberOfVersionsToRun + " GTM container versions.\r\n\r\n"
                + "This will take approximately " + runTimeApproxMins + " minutes to complete due to GTM API request limits.\r\n\r\n"
                + "Data is collected in chunks due to the Google Sheets execution window.\r\n\r\n"
                + "For a complete GTM Version History, you will need to run the script the following amount of times: " + numberOfExecutionsRemaining

        }

    } else {

        // If latestVersion == versionEnd then this is the final run
        if (versionEndNum == latestVersionNumber) {

            status = "About to fetch data for " + numberOfVersionsToRun + " GTM container versions, "
                + "starting from Version " + versionStartNum + ".\r\n"
                + "This will take approximately " + runTimeApproxMins + " minutes to complete due to GTM API request limits.\r\n\r\n"
                + "This is the final time you will need to run the script for a complete GTM Version History."

        } else {

            status = "About to fetch data for " + numberOfVersionsToRun + " GTM container versions, "
                + "continuing from the previous script by starting from Version " + versionStartNum + ".\r\n"
                + "This will take approximately " + runTimeApproxMins + " minutes to complete due to GTM API request limits.\r\n"
                + "Data is collected in chunks due to the Google Sheets execution window.\r\n\r\n"
                + "For a complete GTM Version History, you will need to run the script the following amount of times: " + numberOfExecutionsRemaining

        }

    }

    return statusMessage(status, question);

}

function getVersionHeaders() {

    var headersAPI = TagManager.Accounts.Containers.Version_headers.list(containerPath);
    var allHeaders = headersAPI.containerVersionHeader;
    var parsedHeaders = parseAPIHeaders(allHeaders);

    var latestHeaders = [];
    latestHeaders.push(parsedHeaders[parsedHeaders.length - 1]);

    var allHeadersTableData = objToRangeValues(parsedHeaders);
    var latestHeadersTableData = objToRangeValues(latestHeaders);

    // Print data to relevant sheet
    printToTable(allHeadersTableData, "Timeline - All GTM Headers");
    printToTable(latestHeadersTableData, "Timeline - Latest GTM Headers");
}

function parseAPIHeaders(apiHeaders) {

    var result = [];

    for (var i = 0; i < apiHeaders.length; i++) {
        result.push({
            'accountId': apiHeaders[i].accountId,
            'containerId': apiHeaders[i].containerId,
            'containerVersionId': apiHeaders[i].containerVersionId,
            'numRules': apiHeaders[i].getNumRules() || "0",
            'numTags': apiHeaders[i].getNumTags() || "0",
            'numTriggers': apiHeaders[i].getNumTriggers() || "0",
            'numVariables': apiHeaders[i].getNumVariables() || "0",
            'name': apiHeaders[i].getName() || "",
            'path': apiHeaders[i].path
        })
    }

    return result;
}

function getVersionData(startVersionNum, endVersionNum, latestVersionNumber) {

    var chunkCounter = 1;

    // Fetch data for each container version
    for (var versionNum = startVersionNum; versionNum <= endVersionNum; versionNum++, chunkCounter++) {

        initContainerStats(versionNum);

        // Introduce delay to prevent hitting API quote limits
        Utilities.sleep(apiDelay);
        Logger.log("Fetching container version: (" + versionNum + "/" + latestVersionNumber + ")   Chunk progress: (" + chunkCounter + "/" + chunkSize + ")");

        var versionPath = containerPath + "/versions/" + versionNum;
        var container = TagManager.Accounts.Containers.Versions.get(versionPath);

        for (var i = 0; i < apiTvts.length; i++) {

            var name = apiTvts[i].apiName;
            var id = apiTvts[i].apiId;

            // It is possible for a container to have no tags/variables/triggers, so we first check for this.
            if (!container[name]) {
                continue;
            }

            // Loop through container tags
            var tvts = container[name];
            var currentVersionTvts = [];
            for (var t = 0; t < tvts.length; t++) {
                var tvt = tvts[t];
                var tvtId = tvt[id];
                currentVersionTvts.push(tvtId);

                // Debug
                if (name == "tag" && tvtId == "2") {
                    Logger.log([tvt[id], tvt.name, tvt.fingerprint].join(" - "));
                }

                // Check if tag exists
                if (allTvts[name][tvtId]) {

                    // Check fingerprint for changes (and update modified date)         
                    if (!(allTvts[name][tvtId]["fingerprint"] === tvt.fingerprint)) {

                        // Update relvant tvt
                        allTvts[name][tvtId]["name"] = tvt.name;
                        allTvts[name][tvtId]["fingerprint"] = tvt.fingerprint;
                        allTvts[name][tvtId]["lastModifiedVersion"] = versionNum;
                        allTvts[name][tvtId]["lastModifiedDate"] = containerVersionDates[versionNum];
                        allTvts[name][tvtId]["modifiedVersionHistory"].push(versionNum);

                        // Update container stats
                        updateContainerStats(versionNum, "modification", name)
                    }

                } else {

                    // New tag so create it.        
                    allTvts[name][tvtId] = {
                        "id": tvtId.toString(),
                        "name": tvt.name,
                        "fingerprint": tvt.fingerprint,
                        "createdVersion": versionNum,
                        "createdDate": containerVersionDates[versionNum],
                        "lastModifiedVersion": versionNum,
                        "lastModifiedDate": containerVersionDates[versionNum],
                        "modifiedVersionHistory": [versionNum],
                        "deletedVersion": "",
                        "deletedDate": ""
                    }

                    // Update container stats
                    updateContainerStats(versionNum, "creation", name)
                }

            }

            // Detect deleted tags    
            var deletedTvts = activeTvts[name].filter(function (el) {
                return currentVersionTvts.indexOf(el) < 0;
            });

            for (var d = 0; d < deletedTvts.length; d++) {

                var delId = deletedTvts[d];

                allTvts[name][delId]["lastModifiedVersion"] = versionNum;
                allTvts[name][delId]["lastModifiedDate"] = containerVersionDates[versionNum];
                allTvts[name][delId]["deletedVersion"] = versionNum;
                allTvts[name][delId]["deletedDate"] = containerVersionDates[versionNum];
                allTvts[name][delId]["modifiedVersionHistory"].push(versionNum);

                // Update container stats
                updateContainerStats(versionNum, "deletion", name);
            }

            // Update active tags to current version
            activeTvts[name] = currentVersionTvts;

        }

    }

}

function initContainerStats(versionNum) {
    containerStats[versionNum] = {
        "versionNumber": versionNum,
        "creation": {
            "tag": 0,
            "variable": 0,
            "trigger": 0,
            "total": 0
        },
        "modification": {
            "tag": 0,
            "variable": 0,
            "trigger": 0,
            "total": 0
        },
        "deletion": {
            "tag": 0,
            "variable": 0,
            "trigger": 0,
            "total": 0
        }
    }
}

function updateContainerStats(versionNum, stat, name) {
    containerStats[versionNum][stat][name]++;
    containerStats[versionNum][stat]["total"]++;
}

function printContainerVersionData() {
    for (var i = 0; i < apiTvts.length; i++) {

        var name = apiTvts[i].apiName;
        var id = apiTvts[i].apiId;
        var sheet = apiTvts[i].sheetName;

        // Convert Dicts into Lists for writing to sheet
        var tvtsList = [];
        var tvtsIds = Object.keys(allTvts[name]).sort();
        for (var x = 0; x < tvtsIds.length; x++) {
            tvtsList.push(allTvts[name][tvtsIds[x]]);
        }

        // Sort by Name
        var tvtsSortedList = tvtsList.sort(sortByName);

        // Convert to table ranges
        var tvtsTableData = objToRangeValues(tvtsSortedList);

        // Print data to relevant sheet
        printToTable(tvtsTableData, sheet);

    }
}

function printContainerStatsData() {

    // Convert Dicts into Lists for writing to sheet
    var containerStatsList = [];
    var containerVersions = Object.keys(containerStats).sort();
    for (var x = 0; x < containerVersions.length; x++) {
        containerStatsList.push(flattenObject(containerStats[containerVersions[x]]));
    }

    // Sort by Name
    var containerStatsSortedList = containerStatsList.sort(sortByVersionNumber);

    // Convert to table ranges
    var containerStatsTableData = objToRangeValues(containerStatsSortedList);

    // Print data to relevant sheet
    printToTable(containerStatsTableData, containerStatsSheetName);

}

function getContainerVersionDates() {

    var result = {};

    var containerData = readFromTable("Timeline - GTM Container");
    for (var r = 0; r < containerData.length; r++) {
        var row = containerData[r];

        // Parse date as string
        var date = row[3];
        if (date instanceof Date) {
            date = date.toLocaleDateString("en-GB");
        }

        result[row[0]] = date;
    }

    return result;
}

function resetChunkDump() {

    if (statusMessage("About to delete all previous GTM container history data.", "Do you want to proceed?")) {

        var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(chunkDataSheetName);
        var lastColumnWithData = sheet.getLastColumn();
        var numColumnsWithData = lastColumnWithData - chunkDataColumn + 1;

        sheet.getRange(chunkLastVersionRow, chunkDataColumn).setValue(0);
        sheet.getRange(chunkAllTvtsRow, chunkDataColumn, 1, numColumnsWithData).clearContent();
        sheet.getRange(chunkActiveTvtsRow, chunkDataColumn, 1, numColumnsWithData).clearContent();
        sheet.getRange(chunkContainerStatsRow, chunkDataColumn, 1, numColumnsWithData).clearContent();

        statusMessage("All previous GTM Container version data has been reset.");
        return true;

    } else {
        statusMessage("No previous GTM container history data has been removed");
        return false;
    }
}

function updateChunkDump(lastVersionRan) {

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(chunkDataSheetName);

    sheet.getRange(chunkLastVersionRow, chunkDataColumn).setValue(lastVersionRan);

    var allTvtsJSON = JSON.stringify(allTvts);
    var allTvtsJSONCells = splitSubstring(allTvtsJSON, cellCharLimit);
    for (var i = 0; i < allTvtsJSONCells.length; i++) {
        sheet.getRange(chunkAllTvtsRow, chunkDataColumn + i).setValue(allTvtsJSONCells[i]);
    }

    var activeTvtsJSON = JSON.stringify(activeTvts);
    var activeTvtsJSONCells = splitSubstring(activeTvtsJSON, cellCharLimit);
    for (var i = 0; i < activeTvtsJSONCells.length; i++) {
        sheet.getRange(chunkActiveTvtsRow, chunkDataColumn + i).setValue(activeTvtsJSONCells[i]);
    }

    var containerStatsJSON = JSON.stringify(containerStats);
    var containerStatsJSONCells = splitSubstring(containerStatsJSON, cellCharLimit);
    for (var i = 0; i < containerStatsJSONCells.length; i++) {
        sheet.getRange(chunkContainerStatsRow, chunkDataColumn + i).setValue(containerStatsJSONCells[i]);
    }
}

function readChunkDump() {

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(chunkDataSheetName);
    var lastColumnWithData = sheet.getLastColumn();
    var numColumnsWithData = lastColumnWithData - chunkDataColumn + 1;

    // Read values from sheet
    var chunkVersionRan = sheet.getRange(chunkLastVersionRow, chunkDataColumn).getValue();

    var chunkAllTvts = sheet.getRange(chunkAllTvtsRow, chunkDataColumn, 1, numColumnsWithData).getValues();
    var allTvtsJSON = chunkAllTvts[0].join("").trim();

    var chunkActiveTvts = sheet.getRange(chunkActiveTvtsRow, chunkDataColumn, 1, numColumnsWithData).getValues();
    var activeTvtsJSON = chunkActiveTvts[0].join("").trim();

    var chunkContainerStats = sheet.getRange(chunkContainerStatsRow, chunkDataColumn, 1, numColumnsWithData).getValues();
    var containerStatsJSON = chunkContainerStats[0].join("").trim();

    try {
        allTvts = JSON.parse(allTvtsJSON);
        activeTvts = JSON.parse(activeTvtsJSON);
        containerStats = JSON.parse(containerStatsJSON);
        lastVersionRan = parseInt(chunkVersionRan);
    } catch (e) {
        Logger.log("No chunk data was able to be read.");
    }

}

function statusMessage(status, question) {
    var ui = SpreadsheetApp.getUi();
    if (question) {
        var result = ui.alert(status, question, ui.ButtonSet.YES_NO);
        if (result == ui.Button.YES) {
            return true;
        } else {
            return false;
        }
    } else {
        ui.alert(status);
    }
}

function readFromTable(sheetName) {

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);

    // Get range data
    var lastRow = sheet.getLastRow();
    var lastColumn = sheet.getLastColumn();
    var tableRange = sheet.getRange(tableStartRow, tableStartColumn, lastRow - tableStartRow + 1, lastColumn - tableStartColumn + 1);

    return tableRange.getValues();
}


function getCellFromSheet(row, column, sheetName) {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);

    var cellRange = sheet.getRange(row, column);

    return cellRange.getValue();
}


function printToTable(tableData, sheetName) {

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);

    // Clear table first
    var lastRow = sheet.getLastRow();
    var lastColumn = sheet.getLastColumn();

    if (lastRow - tableStartRow + 1 > 0) {
        var currentRange = sheet.getRange(tableStartRow, tableStartColumn, lastRow - tableStartRow + 1, lastColumn - tableStartColumn + 1);
        currentRange.clearContent();
    }

    // Get new data dimensions
    var tableDataRowCount = tableData.length;
    var tableDataColumnCount = tableData[0].length
    var tableRange = sheet.getRange(tableStartRow, tableStartColumn, tableDataRowCount, tableDataColumnCount);

    tableRange.setValues(tableData);
}

function objToRangeValues(obj) {
    var fields = Object.keys(obj[0])
    var replacer = function (key, value) { return value === null ? '' : value }
    var rangeValues = obj.map(function (row) {
        return fields.map(function (fieldName) {
            var test = row[fieldName];
            return (JSON.stringify(row[fieldName], replacer)).replace(/"/g, '');
        })
    })

    rangeValues.unshift(fields);

    return rangeValues;
}

// https://stackoverflow.com/questions/21294302/converting-milliseconds-to-minutes-and-seconds-with-javascript
function millisToMinutes(millis) {
    var minutes = Math.floor(millis / 60000);
    var seconds = ((millis % 60000) / 1000).toFixed(0);
    return minutes + ":" + (seconds < 10 ? '0' : '') + seconds;
}

function sortByName(a, b) {

    if (a.name < b.name) {
        return -1;
    }
    if (a.name > b.name) {
        return 1;
    }
    return 0;
}

function sortByVersionNumber(a, b) {

    if (a.versionNumber < b.versionNumber) {
        return -1;
    }
    if (a.versionNumber > b.versionNumber) {
        return 1;
    }
    return 0;
}

// https://jsperf.com/string-split-by-length/3
function splitSubstring(str, len) {
    var ret = [];
    for (var offset = 0, strLen = str.length; offset < strLen; offset += len) {
        ret.push(str.substring(offset, offset + len));
    }
    return ret;
}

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
