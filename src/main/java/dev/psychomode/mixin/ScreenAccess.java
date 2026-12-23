package dev.psychomode.mixin;

import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

@Mixin(AbstractContainerScreen.class)
public interface ScreenAccess {
	@Accessor("leftPos")
	int psychomode$left();

	@Accessor("topPos")
	int psychomode$top();
}
