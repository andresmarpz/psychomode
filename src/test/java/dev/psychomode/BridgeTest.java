package dev.psychomode;

import com.sun.net.httpserver.HttpServer;
import dev.psychomode.agent.Bridge;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class BridgeTest {
	/** The game would not start with it. */
	@Test
	void aPortThatIsNoneIsNoError() throws IOException {
		for (int port : new int[] {-1, 0, 65_535, 70_000}) {
			HttpServer server = Bridge.open(port), next = Bridge.open(port);
			assertNotEquals(server.getAddress().getPort(), next.getAddress().getPort(), "one that is taken is passed over");
			server.stop(0);
			next.stop(0);
		}
	}

	@Test
	void withAllItsPortsTakenItTakesAnother() throws IOException {
		List<HttpServer> all = new ArrayList<>();
		try {
			for (int i = 0; i < 12; i++) all.add(Bridge.open(25_599));
			assertEquals(12, all.stream().map(s -> s.getAddress().getPort()).distinct().count());
		} finally {
			for (HttpServer s : all) s.stop(0);
		}
	}
}
