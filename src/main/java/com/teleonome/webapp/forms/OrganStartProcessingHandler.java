package com.teleonome.webapp.forms;

import java.io.File;
import java.io.IOException;
import java.io.PrintWriter;

import javax.servlet.ServletContext;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;

import org.apache.commons.io.FileUtils;
import org.json.JSONObject;

import com.teleonome.framework.exception.ServletProcessingException;
import com.teleonome.framework.utils.OrganStop;
import com.teleonome.framework.utils.Utils;
import com.teleonome.webapp.servlet.ProcessingFormHandler;

/**
 * "Start Heart / Cerebellum / Hippocampus" on the Diagnostics page (2026-11-22), after "Stop" (the StopOrgan command,
 * see OrganStop): deletes &lt;Organ&gt;Stopped.info and runs the organ's start script, as "Start Hypothalamus" does.
 * No code: starting only gives back what the Medula would do by itself once the stop expires. Nothing is started
 * while a process of the organ is still alive, so there are never two (two Hippocampus share one MQTT client id).
 * -> {"Started": true} or {"error": why}
 */
public class OrganStartProcessingHandler extends ProcessingFormHandler {

	public OrganStartProcessingHandler(HttpServletRequest req, HttpServletResponse res, ServletContext servletContext) {
		super(req, res, servletContext);
	}

	@Override
	public void process() throws ServletProcessingException, IOException {
		JSONObject answer = new JSONObject();
		String organ = request.getParameter("Organ");
		String dir = Utils.getLocalDirectory();
		if (!OrganStop.isOrgan(organ)) {
			answer.put("error", "Unknown organ " + organ);
		} else if (OrganStop.isRunning(organ)) {
			answer.put("error", "The " + organ + " is still running" + (OrganStop.isStopped(dir, organ) ? ": wait for it to stop." : "."));
		} else if (!new File(dir + OrganStop.startScript(organ)).isFile()) {
			answer.put("error", "No " + OrganStop.startScript(organ) + " on this Teleonome.");
		} else {
			FileUtils.deleteQuietly(new File(dir + OrganStop.stopFileName(organ)));
			// as the Medula starts it (same script, from the Teleonome directory), detached from Tomcat
			Runtime.getRuntime().exec(new String[] { "bash", "-c",
					"cd '" + dir + "' && sudo setsid nohup sh " + OrganStop.startScript(organ) + " > /dev/null 2>&1 &" });
			logger.warn(organ + " started from the Diagnostics page");
			answer.put("Started", true);
		}
		response.setContentType("application/json");
		PrintWriter out = response.getWriter();
		out.print(answer.toString());
		out.flush();
		out.close();
	}
}
