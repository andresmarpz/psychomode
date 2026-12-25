import com.mojang.brigadier.CommandDispatcher;
import com.mojang.brigadier.arguments.IntegerArgumentType;
import java.lang.classfile.ClassFile;
import java.lang.classfile.ClassTransform;
import java.lang.classfile.CodeBuilder;
import java.lang.classfile.CodeElement;
import java.lang.classfile.CodeTransform;
import java.lang.constant.ClassDesc;
import java.lang.constant.MethodTypeDesc;
import java.lang.instrument.ClassFileTransformer;
import java.lang.instrument.Instrumentation;
import java.security.ProtectionDomain;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.commands.arguments.coordinates.BlockPosArgument;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

/**
 * Only in test games with Marrow, never in the player's pack. Two commands of the test world's server:
 * {@code /dev stall <ms>}, on which it stands still on its own thread while the game goes on, as {@code DevWorld} has it
 * for Fabric, and {@code /dev use <pos>}, on which it takes the player to have used the block there, screen or no screen.
 * A hook of a mod can't stall the server, since Marrow holds one lock around every hook and the client's would wait with
 * it; and no mod can click a block that it names.
 *
 * <p>A server keeps only a copy of its command tree, so the command is added where the tree is made.
 */
public final class DevCommands {
	private DevCommands() {}

	private static final String COMMANDS = "net/minecraft/commands/Commands";

	public static void premain(String args, Instrumentation game) {
		game.addTransformer(new ClassFileTransformer() {
			@Override
			public byte[] transform(ClassLoader loader, String name, Class<?> was, ProtectionDomain domain, byte[] code) {
				if (!COMMANDS.equals(name)) return null;
				try {
					return added(code);
				} catch (Throwable e) {
					System.out.println("psychomode-test: no dev commands in this game: " + e);
					return null;
				}
			}
		});
	}

	/** The class with a call of {@link #register} at the start of {@code registerVanillaCommands}. */
	private static byte[] added(byte[] code) {
		ClassFile classes = ClassFile.of();
		CodeTransform call = new CodeTransform() {
			@Override
			public void atStart(CodeBuilder b) {
				b.aload(0).invokestatic(ClassDesc.of("DevCommands"), "register",
						MethodTypeDesc.ofDescriptor("(Lcom/mojang/brigadier/CommandDispatcher;)V"));
			}

			@Override
			public void accept(CodeBuilder b, CodeElement element) {
				b.with(element);
			}
		};
		return classes.transformClass(classes.parse(code),
				ClassTransform.transformingMethodBodies(m -> m.methodName().equalsString("registerVanillaCommands"), call));
	}

	/** Called by the game, through the change above. */
	public static void register(CommandDispatcher<CommandSourceStack> commands) {
		commands.register(Commands.literal("dev")
				.then(Commands.literal("stall").then(Commands.argument("ms", IntegerArgumentType.integer(0, 30000)).executes(c -> {
					int ms = IntegerArgumentType.getInteger(c, "ms");
					try {
						Thread.sleep(ms);
					} catch (InterruptedException e) {
						Thread.currentThread().interrupt();
					}
					System.out.println("psychomode-test: the server stood still for " + ms + " ms");
					return 1;
				})))
				.then(Commands.literal("use").then(Commands.argument("at", BlockPosArgument.blockPos()).executes(c -> {
					ServerPlayer player = c.getSource().getPlayerOrException();
					BlockPos at = BlockPosArgument.getBlockPos(c, "at");
					BlockHitResult top = new BlockHitResult(new Vec3(at.getX() + 0.5, at.getY() + 1, at.getZ() + 0.5), Direction.UP, at, false);
					player.gameMode.useItemOn(player, player.level(), player.getMainHandItem(), InteractionHand.MAIN_HAND, top);
					return 1;
				}))));
		System.out.println("psychomode-test: dev commands are ready");
	}
}
