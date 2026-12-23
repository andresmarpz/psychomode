package dev.psychomode.act;

import dev.psychomode.Config;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.util.Mth;
import net.minecraft.world.phys.Vec3;

/**
 * Turns the head as a hand on a mouse does: each frame, speeding up and slowing down (a critically damped spring), by
 * the same call the mouse uses. The target may move, and may change at any time, without a jerk.
 */
public final class Camera {
	private Action owner;
	private int priority;
	private Vec3 point;
	private float yaw;
	private float pitch;
	private double yawSpeed;
	private double pitchSpeed;

	/** Looks at a point until {@link #free}; a lower priority than the current owner's is ignored. */
	public boolean aim(Action by, int priority, Vec3 at) {
		if (!claim(by, priority)) return false;
		point = at;
		return true;
	}

	public boolean turn(Action by, int priority, float yaw, float pitch) {
		if (!claim(by, priority)) return false;
		point = null;
		this.yaw = yaw;
		this.pitch = pitch;
		return true;
	}

	private boolean claim(Action by, int priority) {
		if (owner != null && owner != by && this.priority > priority) return false;
		owner = by;
		this.priority = priority;
		return true;
	}

	public void free(Action by) {
		if (owner == by) owner = null;
	}

	public void stop() {
		owner = null;
		yawSpeed = pitchSpeed = 0;
	}

	public boolean active() {
		return owner != null;
	}

	/** How many degrees the head is from its target. */
	public double error(LocalPlayer p) {
		if (owner == null) return 0;
		float[] t = target(p, 1);
		return Math.hypot(Mth.wrapDegrees(t[0] - p.getYRot()), t[1] - p.getXRot());
	}

	private float[] target(LocalPlayer p, float partial) {
		return point == null ? new float[] {yaw, pitch} : angles(p.getEyePosition(partial), point);
	}

	public static float[] angles(Vec3 eye, Vec3 at) {
		double dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z;
		return new float[] {
			(float) Math.toDegrees(Math.atan2(dz, dx)) - 90,
			(float) -Math.toDegrees(Math.atan2(dy, Math.hypot(dx, dz))),
		};
	}

	/** Degrees between where the player looks and a point. */
	public static double angleTo(LocalPlayer p, Vec3 at) {
		float[] a = angles(p.getEyePosition(), at);
		return Math.hypot(Mth.wrapDegrees(a[0] - p.getYRot()), a[1] - p.getXRot());
	}

	/** One frame of {@code dt} seconds. */
	public void frame(LocalPlayer p, float partial, double dt) {
		if (owner == null || dt <= 0) return;
		dt = Math.min(dt, 0.1);
		float[] t = target(p, partial);
		double w = Config.get().cameraSpeed;
		double dYaw = step(Mth.wrapDegrees(t[0] - p.getYRot()), w, dt, true);
		double dPitch = step(Math.clamp(t[1], -90f, 90f) - p.getXRot(), w, dt, false);
		p.turn(dYaw / 0.15, dPitch / 0.15);
	}

	/** The exact motion of the spring over {@code dt}, so it is the same at any frame rate. */
	private double step(double error, double w, double dt, boolean isYaw) {
		double v = isYaw ? yawSpeed : pitchSpeed;
		double decay = Math.exp(-w * dt);
		double b = w * error - v;
		double moved = error - (error + b * dt) * decay;
		double speed = (v + w * b * dt) * decay;
		if (isYaw) yawSpeed = speed;
		else pitchSpeed = speed;
		return moved;
	}
}
