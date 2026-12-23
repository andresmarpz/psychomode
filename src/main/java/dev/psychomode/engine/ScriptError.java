package dev.psychomode.engine;

/** An error a script sees as thrown by the function it called. It carries no Java stack: it is an answer, not a bug. */
public final class ScriptError extends RuntimeException {
	public final String name;

	public ScriptError(String message) {
		this("Error", message);
	}

	public ScriptError(String name, String message) {
		super(message, null, false, false);
		this.name = name;
	}
}
