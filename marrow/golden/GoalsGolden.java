import dev.psychomode.nav.Goals;
import dev.psychomode.nav.Planner;
import net.minecraft.core.BlockPos;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * Runs the original Goals.near and Goals.column on seeded inputs and writes each with what came of it to the file named
 * by the first argument. A line is: kind, reach, up, down, targets as x,y,z;..., the place asked about, then whether it
 * is reached and the bits of the distance. pm_walk's golden_tests.blood reads it.
 */
public final class GoalsGolden {
	public static void main(String[] args) throws IOException {
		Random r = new Random(1);
		List<String> lines = new ArrayList<>();
		double[] reaches = {0, 1, 1.5, 3, 4.5};
		for (int n = 0; n < 400; n++) {
			boolean column = n % 4 == 0;
			double reach = reaches[r.nextInt(reaches.length)];
			Goals.Slope slope = r.nextBoolean() ? Goals.Slope.WALK : Goals.Slope.WORK;
			List<BlockPos> targets = new ArrayList<>();
			StringBuilder text = new StringBuilder();
			for (int i = column ? 0 : r.nextInt(3); i >= 0; i--) {
				BlockPos p = new BlockPos(r.nextInt(17) - 8, r.nextInt(9) - 4, r.nextInt(17) - 8);
				targets.add(p);
				text.append(text.isEmpty() ? "" : ";").append(p.getX()).append(',').append(p.getY()).append(',').append(p.getZ());
			}
			// Mostly near the first target, so that both answers come up.
			BlockPos near = targets.getFirst();
			int spread = r.nextInt(3) == 0 ? 17 : 5;
			int x = near.getX() + r.nextInt(spread) - spread / 2, y = near.getY() + r.nextInt(spread) - spread / 2, z = near.getZ() + r.nextInt(spread) - spread / 2;
			Planner.Goal goal = column ? Goals.column(near.getX(), near.getZ(), reach) : Goals.near(targets, reach, slope);
			lines.add((column ? 1 : 0) + " " + reach + " " + slope.up() + " " + slope.down() + " " + text + " " + x + " " + y + " " + z
				+ " " + (goal.reached(x, y, z) ? 1 : 0) + " " + Double.doubleToLongBits(goal.distance(x, y, z)));
		}
		Files.write(Path.of(args[0]), lines, StandardCharsets.UTF_8);
	}
}
