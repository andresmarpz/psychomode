package dev.psychomode;

import dev.psychomode.agent.Waits;
import org.junit.jupiter.api.Test;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class WaitsTest {
	private final Waits<String> waits = new Waits<>();

	@Test
	void whatIsOverBeforeTheWaitIsToldAtOnce() {
		assertEquals("done", waits.begin(false, () -> true, () -> "done").told.getNow(null));
	}

	@Test
	void whatHasNoTimeToWaitIsToldAtOnce() {
		assertEquals("runs", waits.begin(true, () -> false, () -> "runs").told.getNow(null));
	}

	@Test
	void theFirstLookAfterTheEndTells() {
		AtomicBoolean over = new AtomicBoolean();
		var w = waits.begin(false, over::get, () -> "done");
		waits.look();
		assertFalse(w.told.isDone());
		over.set(true);
		waits.look();
		assertEquals("done", w.told.getNow(null));
	}

	@Test
	void isToldOnce() {
		AtomicInteger told = new AtomicInteger();
		AtomicBoolean over = new AtomicBoolean();
		var w = waits.begin(false, over::get, () -> "" + told.incrementAndGet());
		over.set(true);
		waits.look();
		waits.look();
		waits.giveUp(w);
		assertEquals(1, told.get());
	}

	@Test
	void whoGivesUpIsToldHowItIs() {
		var w = waits.begin(false, () -> false, () -> "runs");
		waits.giveUp(w);
		assertEquals("runs", w.told.getNow(null));
	}

	@Test
	void anErrorEndsOnlyItsOwnWait() {
		AtomicBoolean over = new AtomicBoolean();
		var bad = waits.begin(false, () -> { if (over.get()) throw new IllegalStateException("bad"); return false; }, () -> "never");
		var good = waits.begin(false, over::get, () -> "done");
		over.set(true);
		waits.look();
		assertEquals("bad", assertThrows(ExecutionException.class, bad.told::get).getCause().getMessage());
		assertEquals("done", good.told.getNow(null));
	}

	/** Ends come from the game's thread at any moment around the beginning of the wait. */
	@Test
	void noEndIsMissed() throws Exception {
		try (var game = Executors.newSingleThreadExecutor()) {
			for (int i = 0; i < 2000; i++) {
				AtomicBoolean over = new AtomicBoolean();
				CompletableFuture<Void> ended = CompletableFuture.runAsync(() -> game.execute(() -> {
					over.set(true);
					waits.look();
				}));
				var w = game.submit(() -> waits.begin(false, over::get, () -> "done")).get();
				assertEquals("done", w.told.get(5, TimeUnit.SECONDS));
				ended.get();
			}
		}
	}
}
