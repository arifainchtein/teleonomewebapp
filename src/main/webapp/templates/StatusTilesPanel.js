// 2026-12-23: a panel of tiles coloured by a status the Teleonome worked out (Chinampa-HomePage-Design.pdf: is each
// water reading good for the fish in the tank). The panel's style is "Status Tiles Panel"; its chain has a dene per tile:
//   Panel Data Source Pointer   the reading (any DeneWord)
//   Panel Status Source Pointer its status DeneWord: green, yellow, red or grey
//   Panel Display Name, Panel In Panel Position, and optionally Decimals
// and optionally a "Tiles Settings" dene:
//   Subject Pointer        who the colours are for (the fish): shown in the heading, and the name of its profile
//   Profiles Pointer       the chain of profiles: "<reading> Green Minimum / Maximum" is shown on the tile
//   Module Serial Pointer  the serial number of the module the readings come from: gives their age and the charts
//   Link Page Pointer      a page's dene in Human Interface Control Parameters: a link to it in the heading
// The colours are the Teleonome's; the page only turns a tile grey when its reading is over 5 minutes old, in case the
// Teleonome itself has stopped. Needs DSLayout.js (dsEsc, dsWord ...). Leaves 5 divs open: renderPageByPointer closes them.
var STATUS_TILES_STALE_SECONDS = 300;
var STATUS_TILES_LOOK = {
	green:  { bg: "#e3f4e6", line: "#2e9e44", text: "Good" },
	yellow: { bg: "#fff4cc", line: "#e0a800", text: "Borderline" },
	red:    { bg: "#fbdcd9", line: "#d32f2f", text: "Bad" },
	grey:   { bg: "#eceff1", line: "#90a4ae", text: "No reading" }
};

function statusTilesValue(pointer) {
	if (!pointer) return undefined;
	var w = getDeneWordByIdentityPointer(pointer, COMPLETE);
	return w ? w.Value : undefined;
}

// the module (telepathon chain) with this serial number, or null
function statusTilesModule(serial) {
	var nucleus = serial ? getTelepathonsDeneChains() : null;
	var chains = nucleus && nucleus.DeneChains ? nucleus.DeneChains : [];
	for (var i = 0; i < chains.length; i++) {
		if (String(chains[i]["Serial Number"] || "").toLowerCase() === String(serial).toLowerCase()) return chains[i];
	}
	return null;
}

function statusTilesAge(seconds) {
	if (seconds < 60) return "just now";
	if (seconds < 3600) return Math.floor(seconds / 60) + " min ago";
	if (seconds < 86400) return Math.floor(seconds / 3600) + " h ago";
	return Math.floor(seconds / 86400) + " d ago";
}

class StatusTilesPanel {
	process(title, panelDeneChain) {
		var denes = (panelDeneChain && panelDeneChain.Denes) || [];
		var settings = denes.filter(function (d) { return d.Name === "Tiles Settings"; })[0];
		var subject = statusTilesValue(dsWord(settings, "Subject Pointer"));
		var profiles = dsWord(settings, "Profiles Pointer");
		var module = statusTilesModule(statusTilesValue(dsWord(settings, "Module Serial Pointer")));
		var readingSeconds = module && module["Seconds Time"] ? Number(module["Seconds Time"]) : Math.floor(pulseTimestampMilliseconds / 1000);

		var link = "", linkPointer = dsWord(settings, "Link Page Pointer");
		if (linkPointer) {
			var position = parseInt(statusTilesValue(linkPointer + ":Page Position"), 10);
			if (!isNaN(position)) link = '<a href="javascript:setPageToDisplay(' + position + ')" style="font-size:14px;">'
				+ dsEsc(statusTilesValue(linkPointer + ":Page Title")) + ' &rsaquo;</a>';
		}

		var html = '<div class="col-lg-12"><div class="bs-component"><div class="panel panel-default">'
			+ '<div class="panel-heading" style="display:flex;align-items:center;justify-content:space-between;"><h4 style="margin:0;">' + dsEsc(title)
			+ (subject ? ' <small>for ' + dsEsc(subject) + '</small>' : '') + '</h4>' + link + '</div><div class="panel-body"><div>'
			+ '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;">';
		dsSortByPosition(denes).forEach(function (d) {
			if (d !== settings && dsWordByType(d, DENEWORD_TYPE_PANEL_DATA_SOURCE_POINTER)) html += statusTile(d, module, readingSeconds, profiles && subject ? profiles + ":" + subject : null);
		});
		return html + '</div>';   // 5 open: col, component, panel, body, 1 here
	}
}

function statusTile(dene, module, readingSeconds, profile) {
	var word = dsSourceWord(dene) || {};
	var status = String(statusTilesValue(dsWordByType(dene, DENEWORD_TYPE_PANEL_STATUS_SOURCE_POINTER)) || "").toLowerCase();
	if (!STATUS_TILES_LOOK.hasOwnProperty(status)) status = "grey";
	var name = dsWordByType(dene, DENEWORD_TYPE_PANEL_DATA_DISPLAY_NAME) || word.Name;
	var f = dsFormat(word), number = parseFloat(f.v), decimals = parseInt(dsWord(dene, "Decimals"), 10);
	var value = !isNaN(number) && !isNaN(decimals) ? number.toFixed(decimals) : f.v;
	if (f.u === word.Name) f.u = "";   // pH's units are "pH"

	var range = "";
	if (profile) {
		var low = statusTilesValue(profile + ":" + word.Name + " Green Minimum"), high = statusTilesValue(profile + ":" + word.Name + " Green Maximum");
		if (low !== undefined && high !== undefined) range = "Good: " + low + " to " + high;
		else if (low !== undefined) range = "Good: " + low + " and up";
		else if (high !== undefined) range = "Good: up to " + high;
	}
	var charts = "";
	if (module && dsModuleHasWord(module, word.Name)) {
		charts = [["1h", 3600000], ["24h", 86400000], ["7d", 604800000]].map(function (r) {
			return '<button type="button" class="btn btn-xs btn-default telepathon-history-value" data-telepathonname="' + dsEsc(module.Name)
				+ '" data-denename="Purpose" data-denewordname="' + dsEsc(word.Name) + '" data-range="' + r[1] + '" aria-label="' + r[0] + ' chart of ' + dsEsc(name) + '">' + r[0] + '</button>';
		}).join(" ");
	}
	return '<div class="status-tile" data-status="' + status + '" data-seconds="' + readingSeconds + '" style="border-radius:8px;border-left:8px solid;padding:10px 12px;color:#1d2420;text-align:left;">'
		+ '<div style="font-size:14px;font-weight:600;">' + dsEsc(name) + '</div>'
		+ '<div style="font-size:30px;font-weight:700;line-height:1.2;"><span class="status-tile-value" data-value="' + dsEsc(value) + '"></span>'
		+ (f.u ? '<span style="font-size:14px;font-weight:600;"> ' + dsEsc(f.u) + '</span>' : '') + '</div>'
		+ '<div class="status-tile-text" style="font-size:14px;font-weight:600;"></div>'
		+ '<div style="font-size:12px;color:#4d5a53;">' + dsEsc(range) + '&nbsp;</div>'
		+ '<div class="status-tile-age" style="font-size:12px;color:#4d5a53;margin-bottom:6px;"></div>' + charts + '</div>';
}

function dsModuleHasWord(module, wordName) {
	return (module.Denes || []).some(function (d) { return d.Name === "Purpose" && dsWord(d, wordName) !== undefined; });
}

// colours, text and age of the tiles on the page: after each render, and every 10 s so the age moves between pulses
function refreshStatusTiles() {
	$(".status-tile").each(function () {
		var age = Math.max(0, Date.now() / 1000 - Number(this.getAttribute("data-seconds")));
		var status = age > STATUS_TILES_STALE_SECONDS ? "grey" : this.getAttribute("data-status");
		var look = STATUS_TILES_LOOK[status];
		var value = $(this).find(".status-tile-value");
		$(this).css({ backgroundColor: look.bg, borderLeftColor: look.line });
		value.text(status === "grey" ? "—" : value.attr("data-value"));
		$(this).find(".status-tile-text").text(look.text);
		$(this).find(".status-tile-age").text("Last read " + statusTilesAge(age));
	});
}
setInterval(refreshStatusTiles, 10 * 1000);
