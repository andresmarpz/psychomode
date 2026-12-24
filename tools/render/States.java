import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.StringJoiner;
import net.minecraft.SharedConstants;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.Bootstrap;
import net.minecraft.world.entity.EntityTypes;
import net.minecraft.world.level.EmptyBlockGetter;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.shapes.BooleanOp;
import net.minecraft.world.phys.shapes.Shapes;
import net.minecraft.world.phys.shapes.VoxelShape;

/**
 * Asks the game itself what each block state does to light and to monsters, for `render states`, which compares it with
 * the lists in glow.blood. No game window: java -cp MINECRAFT.jar;ITS_LIBRARIES States.java OUT.tsv
 */
public final class States {
	private States() {}

	public static void main(String[] args) throws Exception {
		SharedConstants.tryDetectVersion();
		Bootstrap.bootStrap();
		try (PrintStream out = new PrintStream(args[0], StandardCharsets.UTF_8)) {
			for (Block block : BuiltInRegistries.BLOCK) {
				for (BlockState s : block.getStateDefinition().getPossibleStates()) out.println(line(s));
			}
		}
		System.exit(0);
	}

	private static String line(BlockState s) {
		var level = EmptyBlockGetter.INSTANCE;
		var at = BlockPos.ZERO;
		String name = s.toString();
		name = name.substring(name.indexOf("minecraft:") + 10).replace("}", "");
		boolean shaped = s.canOcclude() && s.useShapeForLightOcclusion();
		StringJoiner sides = new StringJoiner(",");
		for (Direction d : Direction.values()) sides.add(shaped ? side(s.getFaceOcclusionShape(d), d) : "-");
		VoxelShape body = s.getCollisionShape(level, at);
		// Where the legs of a monster in the middle of the block are.
		boolean touched = Shapes.joinIsNotEmpty(body, Shapes.box(.2, 0, .2, .8, .9, .8), BooleanOp.AND);
		Object[] columns = {name, s.getLightEmission(), s.getLightDampening(), sides, s.getShadeBrightness(level, at),
			s.isLightPermeable(), s.isSolidRender(), s.isValidSpawn(level, at, EntityTypes.ZOMBIE),
			s.isCollisionShapeFullBlock(level, at), s.isSignalSource(), s.getFluidState().isEmpty(), s.emissiveRendering(),
			EntityTypes.ZOMBIE.isBlockDangerous(s), body.isEmpty(), touched};
		StringJoiner out = new StringJoiner("\t");
		for (Object c : columns) out.add(c.toString());
		return out.toString();
	}

	/** The rectangles of a side in sixteenths, F for all of it and - for nothing. */
	private static String side(VoxelShape shape, Direction d) {
		if (shape.isEmpty()) return "-";
		StringJoiner out = new StringJoiner("+");
		for (AABB a : shape.toAabbs()) {
			boolean alongZ = d.getAxis() == Direction.Axis.X;
			boolean flat = d.getAxis() == Direction.Axis.Y;
			out.add(part(alongZ ? a.minZ : a.minX) + "." + part(flat ? a.minZ : a.minY) + "."
				+ part(alongZ ? a.maxZ : a.maxX) + "." + part(flat ? a.maxZ : a.maxY));
		}
		String all = out.toString();
		return all.equals("0.0.16.16") ? "F" : all;
	}

	private static long part(double v) {
		return Math.round(v * 16);
	}
}
