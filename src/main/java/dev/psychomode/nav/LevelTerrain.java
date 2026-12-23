package dev.psychomode.nav;

import dev.psychomode.act.Items;
import it.unimi.dsi.fastutil.longs.LongSet;
import it.unimi.dsi.fastutil.objects.Reference2ObjectOpenHashMap;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.tags.BlockTags;
import net.minecraft.tags.FluidTags;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.CampfireBlock;
import net.minecraft.world.level.block.DoorBlock;
import net.minecraft.world.level.block.FallingBlock;
import net.minecraft.world.level.block.TrapDoorBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.chunk.status.ChunkStatus;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.shapes.VoxelShape;

import java.util.function.Predicate;

/** The loaded world. Reads chunks directly and sorts each kind of block once, so a search can run on any thread. */
public final class LevelTerrain implements Terrain {
	private final ClientLevel level;
	private final LocalPlayer player;
	private final Predicate<BlockState> dig;
	private final LongSet digAt;
	private final Reference2ObjectOpenHashMap<BlockState, Cell> known = new Reference2ObjectOpenHashMap<>();
	private final BlockPos.MutableBlockPos pos = new BlockPos.MutableBlockPos();
	private LevelChunk chunk;
	private int chunkX = Integer.MIN_VALUE;
	private int chunkZ;

	/**
	 * @param dig   what may be dug away; null for nothing
	 * @param digAt where, or null for anywhere
	 */
	public LevelTerrain(LocalPlayer player, Predicate<BlockState> dig, LongSet digAt) {
		this.digAt = digAt;
		this.level = (ClientLevel) player.level();
		this.player = player;
		this.dig = dig;
	}

	@Override
	public Cell cell(int x, int y, int z) {
		if (level.isOutsideBuildHeight(y)) return Cell.NOTHING;
		int cx = x >> 4, cz = z >> 4;
		if (cx != chunkX || cz != chunkZ) {
			chunk = level.getChunkSource().getChunk(cx, cz, ChunkStatus.FULL, false);
			chunkX = cx;
			chunkZ = cz;
		}
		if (chunk == null) {
			chunkX = Integer.MIN_VALUE;
			return Cell.NOTHING;
		}
		BlockState state = chunk.getBlockState(pos.set(x, y, z));
		Cell cell = known.get(state);
		if (cell == null) {
			cell = sort(state);
			// What running water is depends on the block below.
			if (state.getFluidState().isEmpty() || state.getFluidState().isSource()) known.put(state, cell);
		}
		return cell.dig() >= 0 && digAt != null && !digAt.contains(pos.asLong()) ? new Cell(cell.kind(), cell.top(), -1, cell.falls()) : cell;
	}

	@Override
	public boolean edge(int x, int y, int z, int dx, int dz) {
		BlockPos below = new BlockPos(x, y - 1, z);
		BlockState s = level.getBlockState(below);
		if (s.isCollisionShapeFullBlock(level, below)) return true;
		VoxelShape shape = s.getCollisionShape(level, below);
		if (shape.isEmpty()) return true;
		for (AABB box : shape.toAabbs()) {
			boolean there = dx > 0 ? box.maxX > 0.9 : dx < 0 ? box.minX < 0.1 : dz > 0 ? box.maxZ > 0.9 : box.minZ < 0.1;
			if (there && box.maxY > 0.8) return true;
		}
		return false;
	}

	@Override
	public boolean tender(int x, int y, int z) {
		return level.getBlockState(new BlockPos(x, y - 1, z)).is(Blocks.FARMLAND);
	}

	private boolean holds(BlockPos below) {
		BlockState s = level.getBlockState(below);
		return s.getFluidState().isSource() || !s.getCollisionShape(level, below).isEmpty();
	}

	/** How high a body in the middle of the block stands: in a hopper or a cauldron it is down inside the rim. */
	private static double rest(VoxelShape shape) {
		double most = shape.max(Direction.Axis.Y), top = 0;
		for (double a = 0.2; a < 0.9; a += 0.3) for (double b = 0.2; b < 0.9; b += 0.3) top = Math.max(top, shape.max(Direction.Axis.Y, a, b));
		return top > 0 ? Math.min(top, most) : most;
	}

	private Cell sort(BlockState s) {
		var fluid = s.getFluidState();
		if (fluid.is(FluidTags.LAVA)) return new Cell(Kind.LAVA, 0, -1, false);
		if (hurts(s)) return new Cell(Kind.DANGER, 0, -1, false);
		if (s.is(BlockTags.CLIMBABLE) && !s.is(Blocks.SCAFFOLDING)) return new Cell(Kind.CLIMB, 0, -1, false);
		if (s.is(BlockTags.WOODEN_DOORS) || s.is(BlockTags.FENCE_GATES)) return new Cell(Kind.DOOR, 0, -1, false);
		VoxelShape shape = s.getCollisionShape(level, pos);
		double top = shape.isEmpty() ? 0 : rest(shape);
		if (top <= 0.2) {
			// Water that runs down over nothing holds nobody up, carries one off and drowns who stays in it.
			if (fluid.is(FluidTags.WATER)) return new Cell(fluid.isSource() || holds(pos.below()) ? Kind.WATER : Kind.DANGER, 0, -1, false);
			return new Cell(s.canBeReplaced() && top == 0 ? Kind.AIR : Kind.OPEN, (float) top, ticks(s), false);
		}
		boolean stays = s.getBlock() instanceof DoorBlock || s.hasBlockEntity() || !fluid.isEmpty() || s.is(Blocks.ICE);
		float ticks = stays ? -1 : ticks(s);
		boolean upright = s.getBlock() instanceof TrapDoorBlock && s.getValue(TrapDoorBlock.OPEN);
		return new Cell(top > 1 || upright ? Kind.WALL : Kind.SOLID, (float) top, ticks, s.getBlock() instanceof FallingBlock);
	}

	private float ticks(BlockState s) {
		if (dig == null || !dig.test(s)) return -1;
		Items.Tool tool = Items.bestTool(player, s, pos, false);
		return tool == null || tool.ticks() > 2000 ? -1 : (float) tool.ticks();
	}

	private static boolean hurts(BlockState s) {
		return s.is(BlockTags.FIRE) || s.is(Blocks.MAGMA_BLOCK) || s.is(Blocks.CACTUS) || s.is(Blocks.SWEET_BERRY_BUSH)
			|| s.is(Blocks.POWDER_SNOW) || s.is(Blocks.COBWEB) || s.is(Blocks.WITHER_ROSE) || s.is(Blocks.POINTED_DRIPSTONE)
			|| s.is(Blocks.END_PORTAL) || s.is(Blocks.NETHER_PORTAL) || s.getBlock() instanceof CampfireBlock;
	}
}
