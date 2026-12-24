package dev.psychomode;

import dev.psychomode.act.Server;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/** What the server has answered, by the numbers it confirms and by its clock. */
class ServerTest {
	private static void clocks(int n) {
		for (int i = 0; i < n; i++) Server.clock();
	}

	@BeforeEach
	void nothingIsOpen() {
		Server.number(1);
		Server.confirm(1);
		clocks(3);
		assertTrue(Server.answered(Server.moment()));
	}

	@Test
	void aBlockIsAnsweredWhenItsNumberIsConfirmed() {
		Server.number(2);
		var mined = Server.moment();
		Server.number(3);
		assertFalse(Server.answered(mined));
		Server.confirm(2);
		assertTrue(Server.answered(mined));
		assertFalse(Server.answered(Server.moment()), "the next one is still open");
	}

	@Test
	void aServerThatConfirmsNothingIsKnownByItsClock() {
		Server.number(2);
		var mined = Server.moment();
		clocks(2);
		assertFalse(Server.answered(mined));
		clocks(1);
		assertTrue(Server.answered(mined));
	}

	@Test
	void aNumberAnswersForWhatWasAskedBeforeItButNotAfter() {
		Server.ask();
		Server.number(2);
		var before = Server.moment();
		Server.ask();
		var after = Server.moment();
		Server.confirm(2);
		assertTrue(Server.answered(before));
		assertFalse(Server.answered(after));
		clocks(3);
		assertTrue(Server.answered(after));
	}

	@Test
	void inAnotherWorldTheNumbersBeginAgain() {
		Server.number(500);
		Server.confirm(500);
		Server.number(1);
		assertFalse(Server.answered(Server.moment()));
		Server.confirm(1);
		assertTrue(Server.answered(Server.moment()));
	}
}
