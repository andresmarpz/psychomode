package dev.psychomode.agent;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import dev.psychomode.Config;
import dev.psychomode.Psychomode;
import dev.psychomode.engine.Natives;

import java.io.IOException;
import java.net.BindException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * An MCP server on this computer, for AI agents to write and run scripts. It answers only to those who know the token
 * in {@code psychomode/agent.json}, and never to web pages.
 */
public final class Bridge {
	private Bridge() {}

	private static final Gson GSON = new GsonBuilder().disableHtmlEscaping().setPrettyPrinting().create();
	private static final int MOST = 4 << 20;
	/** The ports tried when the first is taken, by another game for one. */
	private static final int PORTS = 10, USUAL = 25599, LAST = 65535;

	private static HttpServer server;
	private static ExecutorService threads;
	private static String token;

	private static Path file() {
		return Psychomode.dir().resolve("agent.json");
	}

	public static synchronized void start() {
		if (server != null) return;
		try {
			token = token();
			server = open(Config.get().agentPort);

			threads = Executors.newCachedThreadPool(r -> {
				Thread t = new Thread(r, "Psychomode agent");
				t.setDaemon(true);
				return t;
			});
			server.setExecutor(threads);
			server.createContext("/mcp", Bridge::handle);
			server.start();
			String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/mcp";
			JsonObject o = new JsonObject();
			o.addProperty("url", url);
			o.addProperty("token", token);
			Files.createDirectories(file().getParent());
			Files.writeString(file(), GSON.toJson(o));
			Psychomode.LOG.info("agents can connect at {}", url);
		} catch (IOException | RuntimeException e) {
			stop();
			Psychomode.LOG.warn("agents can't connect", e);
		}
	}

	/**
	 * At this port or one of the next, or else at any that is free: agent.json says which. It is written by hand in the
	 * settings, so it may be none at all.
	 */
	public static HttpServer open(int port) throws IOException {
		int first = port < 1 || port > LAST ? USUAL : Math.min(port, LAST - PORTS + 1);
		for (int i = 0; i < PORTS; i++) {
			try {
				return HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), first + i), 0);
			} catch (BindException ignored) {
				// Another game has it, or any other program.
			}
		}
		return HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
	}

	public static synchronized void stop() {
		if (server == null) return;
		server.stop(0);
		if (threads != null) threads.shutdownNow();
		server = null;
	}

	/** Answers the calls that wait for something that is so now. For the client thread, after whatever scripts may have done. */
	public static void look() {
		Tools.look();
	}

	/** The same one each time, so agents need to be set up only once. */
	private static String token() throws IOException {
		if (Files.exists(file())) {
			try {
				JsonElement t = JsonParser.parseString(Files.readString(file())).getAsJsonObject().get("token");
				if (t != null && t.getAsString().length() >= 32) return t.getAsString();
			} catch (RuntimeException e) {
				Psychomode.LOG.warn("agent.json was damaged; it gets a new token");
			}
		}
		byte[] random = new byte[24];
		new SecureRandom().nextBytes(random);
		return HexFormat.of().formatHex(random);
	}

	/** What to put in an agent's MCP configuration. */
	public static String setup() {
		JsonObject command = new JsonObject();
		command.addProperty("command", Psychomode.dir().resolve(Natives.PROXY).toAbsolutePath().normalize().toString());
		command.add("args", new JsonArray());
		JsonObject servers = new JsonObject(), root = new JsonObject();
		servers.add("psychomode", command);
		root.add("mcpServers", servers);
		return GSON.toJson(root);
	}

	private static void handle(HttpExchange x) throws IOException {
		try (x) {
			String given = x.getRequestHeaders().getFirst("Authorization");
			boolean known = given != null && MessageDigest.isEqual(given.getBytes(StandardCharsets.UTF_8), ("Bearer " + token).getBytes(StandardCharsets.UTF_8));
			if (x.getRequestHeaders().containsKey("Origin") || !known) {
				answer(x, 401, null);
				return;
			}
			if (!x.getRequestMethod().equals("POST")) {
				answer(x, 405, null);
				return;
			}
			byte[] body = x.getRequestBody().readNBytes(MOST + 1);
			if (body.length > MOST) {
				answer(x, 413, null);
				return;
			}
			JsonObject request;
			try {
				request = JsonParser.parseString(new String(body, StandardCharsets.UTF_8)).getAsJsonObject();
			} catch (RuntimeException e) {
				answer(x, 400, null);
				return;
			}
			if (!request.has("id")) {
				answer(x, 202, null);
				return;
			}
			answer(x, 200, reply(request));
		} catch (RuntimeException e) {
			Psychomode.LOG.warn("a request of an agent failed", e);
		}
	}

	private static JsonObject reply(JsonObject request) {
		JsonObject out = new JsonObject();
		out.addProperty("jsonrpc", "2.0");
		out.add("id", request.get("id"));
		String method = request.has("method") ? request.get("method").getAsString() : "";
		JsonObject params = request.has("params") && request.get("params").isJsonObject() ? request.getAsJsonObject("params") : new JsonObject();
		switch (method) {
			case "initialize" -> {
				JsonObject r = Tools.about();
				if (params.has("protocolVersion")) r.add("protocolVersion", params.get("protocolVersion"));
				out.add("result", r);
			}
			case "ping" -> out.add("result", new JsonObject());
			case "tools/list" -> {
				JsonObject r = new JsonObject();
				r.add("tools", Tools.list());
				out.add("result", r);
			}
			case "tools/call" -> out.add("result", Tools.call(params.get("name").getAsString(),
				params.has("arguments") && params.get("arguments").isJsonObject() ? params.getAsJsonObject("arguments") : new JsonObject(), agent(params)));
			// For the program that agents start, which passes them on.
			case "events/wait" -> {
				try {
					out.add("result", Wake.await(params));
				} catch (InterruptedException e) {
					// The game is closing, which the program sees by itself.
					out.add("result", new JsonObject());
				}
			}
			default -> {
				JsonObject e = new JsonObject();
				e.addProperty("code", -32601);
				e.addProperty("message", "no method " + method);
				out.add("error", e);
			}
		}
		return out;
	}

	/** The session that calls, as OpenCode tells it; others share what they were told. */
	private static String agent(JsonObject params) {
		return params.get("_meta") instanceof JsonObject meta && meta.get("ai.opencode/sessionID") instanceof com.google.gson.JsonPrimitive id ? id.getAsString() : "";
	}

	private static void answer(HttpExchange x, int status, JsonObject body) throws IOException {
		if (body == null) {
			x.sendResponseHeaders(status, -1);
			return;
		}
		// With what is null in a result.
		byte[] bytes = new GsonBuilder().serializeNulls().create().toJson(body).getBytes(StandardCharsets.UTF_8);
		x.getResponseHeaders().set("Content-Type", "application/json");
		x.sendResponseHeaders(status, bytes.length);
		x.getResponseBody().write(bytes);
	}
}
