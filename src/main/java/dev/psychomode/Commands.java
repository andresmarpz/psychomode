package dev.psychomode;

import com.mojang.brigadier.arguments.StringArgumentType;
import com.mojang.brigadier.context.CommandContext;
import com.mojang.brigadier.suggestion.SuggestionProvider;
import dev.psychomode.api.UiApi;
import dev.psychomode.engine.ScriptError;
import dev.psychomode.script.Run;
import dev.psychomode.script.ScriptFile;
import dev.psychomode.ui.ScriptsScreen;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.command.v2.FabricClientCommandSource;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;

import java.util.Map;
import java.util.function.Function;

import static net.fabricmc.fabric.api.client.command.v2.ClientCommands.argument;
import static net.fabricmc.fabric.api.client.command.v2.ClientCommands.literal;

/** {@code /psycho}: run, stop and list scripts, and name places, from the chat. */
final class Commands {
	private Commands() {}

	private static final SuggestionProvider<FabricClientCommandSource> FILES = (c, b) -> {
		for (ScriptFile f : Psychomode.scripts().files()) if (f.id().toLowerCase().startsWith(b.getRemainingLowerCase())) b.suggest(f.id());
		return b.buildFuture();
	};
	private static final SuggestionProvider<FabricClientCommandSource> RUNNING = (c, b) -> {
		for (Run r : Psychomode.scripts().alive()) if (r.script.toLowerCase().startsWith(b.getRemainingLowerCase())) b.suggest(r.script);
		return b.buildFuture();
	};

	/** Only places, as areas are changed with their script. */
	private static final SuggestionProvider<FabricClientCommandSource> PLACES = (c, b) -> {
		Safely.run("suggesting places", () -> {
			for (Map<?, ?> p : UiApi.places().list()) if (p.get("use") == null && p.get("name").toString().toLowerCase().startsWith(b.getRemainingLowerCase())) b.suggest(p.get("name").toString());
		});
		return b.buildFuture();
	};

	static void register() {
		ClientCommandRegistrationCallback.EVENT.register((dispatcher, registries) -> dispatcher.register(literal("psycho")
			.executes(c -> {
				// The chat closes after a command, so the panel opens once it has.
				Minecraft mc = Minecraft.getInstance();
				mc.schedule(() -> mc.gui.setScreen(new ScriptsScreen(null)));
				return 1;
			})
			.then(literal("run").then(argument("script", StringArgumentType.greedyString()).suggests(FILES).executes(c -> {
				String name = StringArgumentType.getString(c, "script");
				try {
					say(c, Component.translatable("psychomode.command.started", Psychomode.scripts().start(name, null).name));
					return 1;
				} catch (ScriptError e) {
					c.getSource().sendError(Component.literal(e.getMessage()));
					return 0;
				}
			})))
			.then(literal("stop")
				.executes(c -> {
					Psychomode.scripts().stopAll();
					say(c, Component.translatable("psychomode.command.stopped_all"));
					return 1;
				})
				.then(argument("script", StringArgumentType.greedyString()).suggests(RUNNING).executes(c -> {
					String name = StringArgumentType.getString(c, "script");
					Run run = Psychomode.scripts().byName(name);
					if (run == null || !run.alive()) {
						c.getSource().sendError(Component.translatable("psychomode.command.not_running", name));
						return 0;
					}
					Psychomode.scripts().stop(run);
					say(c, Component.translatable("psychomode.command.stopped", run.name));
					return 1;
				})))
			.then(literal("place")
				.executes(Commands::listPlaces)
				.then(literal("list").executes(Commands::listPlaces))
				.then(literal("set").then(argument("name", StringArgumentType.greedyString()).suggests(PLACES).executes(c -> place(c, name -> {
					var p = UiApi.setPlace(name, c.getSource().getPlayer().blockPosition(), null);
					return Component.translatable("psychomode.command.place.set", p.get("name"), at(p));
				}))))
				.then(literal("forget").then(argument("name", StringArgumentType.greedyString()).suggests(PLACES).executes(c -> place(c, name -> {
					if (!UiApi.places().forget(name)) throw new ScriptError(Component.translatable("psychomode.command.place.unknown", name).getString());
					return Component.translatable("psychomode.command.place.forgotten", name);
				})))))
			.then(literal("resume").executes(c -> {
				Psychomode.scripts().resume();
				return 1;
			}))
			.then(literal("list").executes(c -> {
				for (ScriptFile f : Psychomode.scripts().files()) {
					Run r = Psychomode.scripts().last(f.id());
					say(c, Component.literal(f.id() + (r != null && r.alive() ? " · " + r.state().name().toLowerCase() + (r.status.isEmpty() ? "" : " · " + r.status) : "")));
				}
				return 1;
			}))));
	}

	private static int place(CommandContext<FabricClientCommandSource> c, Function<String, Component> what) {
		try {
			say(c, what.apply(StringArgumentType.getString(c, "name")));
			return 1;
		} catch (ScriptError e) {
			c.getSource().sendError(Component.literal(e.getMessage()));
			return 0;
		}
	}

	private static int listPlaces(CommandContext<FabricClientCommandSource> c) {
		var all = UiApi.places().list();
		if (all.isEmpty()) say(c, Component.translatable("psychomode.command.place.none"));
		for (Map<?, ?> p : all) say(c, Component.literal(p.get("name") + ": " + at(p) + (p.get("use") == null ? "" : ", " + p.get("use"))));
		return all.size();
	}

	private static String at(Map<?, ?> p) {
		return ((Number) p.get("x")).intValue() + " " + ((Number) p.get("y")).intValue() + " " + ((Number) p.get("z")).intValue() + ", " + p.get("dimension");
	}

	private static void say(CommandContext<FabricClientCommandSource> c, Component text) {
		c.getSource().sendFeedback(text);
	}
}
