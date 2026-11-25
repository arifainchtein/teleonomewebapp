// The Teleonome's side of deviceviews (2026-10-31, DevicesDigitalStables design doc §18). The device cards,
// detail popups and charts now live in the deviceviews library (/deviceviews/*.js, from the deviceviews jar),
// shared with devices.digitalstables.com; this file tells it how to reach this Teleonome's data.
// Loaded after RenderingEngine.js and before HeartComms.js.

// Device type: from the live TelepathonStatus packets (more reliable than the denome's value).
DeviceViewsHost.deviceType = function(name) {
	return telepathonDeviceTypeCache[name] || '';
};

// The last pulse, for devices whose telepathon has no "Local Time".
DeviceViewsHost.pulseTimeMs = function() {
	return pulseTimestampMilliseconds;
};

// Cerebellum values (Daffodil's battery SOC and ledger).
DeviceViewsHost.setting = function(telepathonName, deneWordName) {
	return getCerebellumDeneWordValue(telepathonName, deneWordName);
};

// This Teleonome's own logos, as before.
DeviceViewsHost.logoUrl = function(deviceType) {
	return 'images/' + deviceType + '.svg';
};

// History from the Hippocampus: one Hippocampus_Request, answered on this browser's response channel and
// handed back by displayHippocampusResponse through deviceViewsTakeHistoryResponse. Answers carry the
// telepathon and dene word but not the range.
//
// One request at a time (2026-11-26). The Hippocampus answers in order, and a 7-day request can take 15 s of
// Postgres backfill, so when they were all sent at once (the water network asks for 4 meters × 7 days) the
// later ones ran out of time before the Hippocampus reached them, their answers were thrown away, and the
// water network waited for them forever. Now the timeout starts when the request is sent. When it runs out,
// the caller's optional onFail runs (the water network asks again). An answer arriving after that is dropped.
var deviceViewsHistoryQueue = [];
var deviceViewsHistoryActive = null;
var deviceViewsHistoryLate = [];   // [{key, at}] requests given up on, whose answers may still come
var DEVICE_VIEWS_HISTORY_TIMEOUT_MS = 60000;
var DEVICE_VIEWS_HISTORY_LATE_MS = 300000;   // after this, a late answer is not expected any more

DeviceViewsHost.fetchHistory = function(req, callback, onFail) {
	var nucleus = req.nucleus || NUCLEI_TELEPATHONS;
	deviceViewsHistoryQueue.push({
		key: req.telepathon + ":" + req.deneWord,
		identity: "@" + teleonomeName + ":" + nucleus + ":" + req.telepathon + ":" + req.dene + ":" + req.deneWord,
		range: req.range,
		callback: callback,
		onFail: onFail
	});
	deviceViewsHistoryNext();
};

function deviceViewsHistoryNext() {
	if (deviceViewsHistoryActive || !deviceViewsHistoryQueue.length) return;
	var r = deviceViewsHistoryActive = deviceViewsHistoryQueue.shift();
	try {
		var message = new Paho.MQTT.Message(JSON.stringify({ "Identity": r.identity, "Range": r.range, "RequestId": browserId }));
		message.destinationName = "Hippocampus_Request";
		message.qos = 1;
		console.log("Requesting memory for: " + r.identity);
		mqtt.send(message);
	} catch (e) {
		console.log("Could not request memory for " + r.identity + ": " + e);   // not connected: fails at the timeout
	}
	r.timer = setTimeout(function() {
		if (deviceViewsHistoryActive !== r) return;
		console.log("No answer from the Hippocampus for " + r.identity + " (range " + r.range + ")");
		deviceViewsHistoryActive = null;
		deviceViewsHistoryLate.push({key: r.key, at: Date.now()});
		if (r.onFail) r.onFail();
		deviceViewsHistoryNext();
	}, DEVICE_VIEWS_HISTORY_TIMEOUT_MS);
}

// True when the answer belonged to a deviceviews request (and was handed to it, or dropped as late).
function deviceViewsTakeHistoryResponse(telepathonName, deneWordName, data) {
	var key = telepathonName + ":" + deneWordName, now = Date.now();
	deviceViewsHistoryLate = deviceViewsHistoryLate.filter(function(x) { return now - x.at < DEVICE_VIEWS_HISTORY_LATE_MS; });
	// the Hippocampus answers in order, so a late answer for this key comes before the one being waited for
	for (var i = 0; i < deviceViewsHistoryLate.length; i++) {
		if (deviceViewsHistoryLate[i].key === key) { deviceViewsHistoryLate.splice(i, 1); return true; }
	}
	var r = deviceViewsHistoryActive;
	if (!r || r.key !== key) return false;
	clearTimeout(r.timer);
	deviceViewsHistoryActive = null;
	try { r.callback(data); } finally { deviceViewsHistoryNext(); }
	return true;
}
