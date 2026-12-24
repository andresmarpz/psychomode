# Golden answers

Small Java programs that run the **original** classes on seeded inputs and write inputs and results to a file. The
Blood tests of the port read the file and compare. Run them again only when an original changes, from the root of the
repository, with a JDK 25 as `java` and through `node dev/game.mjs room` like every compiler. `$fastutil` is the
`fastutil-8.5.19.jar` of the Gradle cache, `$out` any folder for classes. `stub/` stands in for the one method of the
game that the planner calls.

```powershell
javac -d $out -cp $fastutil src/main/java/dev/psychomode/nav/Terrain.java src/main/java/dev/psychomode/nav/Planner.java marrow/golden/stub/net/minecraft/core/BlockPos.java marrow/golden/PlannerGolden.java marrow/golden/PlannerBench.java
java -cp "$out;$fastutil" PlannerGolden marrow/golden/planner.txt
java -cp "$out;$fastutil" PlannerBench
```

For `pm_act`, which needs nothing but the JDK:

```powershell
javac -d $out src/main/java/dev/psychomode/act/Wrist.java src/main/java/dev/psychomode/act/CraftPlan.java marrow/golden/ActGolden.java
java -cp $out ActGolden marrow/golden
```


For the goals of `pm_walk`, which needs the built classes of the mod (`node dev/game.mjs build`) and `$cp`, the
classpath of the test game in `run/java.args`:

```powershell
javac -proc:none -cp "build/classes/java/main;$cp" -d $out marrow/golden/GoalsGolden.java
java -cp "build/classes/java/main;$cp;$out" GoalsGolden marrow/golden/goals.txt
```

For the simulated body of `pm_sim`: `record_moves.ts` holds fixed keys on small courses in a Fabric test game
(`up`, then `run marrow/golden/record_moves.ts 600`). The run's own output drops lines; take the 15 `name|...` lines
from `run/logs/latest.log` into `moves.txt`.
