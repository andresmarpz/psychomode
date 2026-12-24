package dev.psychomode.api;

import java.util.HashSet;
import java.util.Set;

/**
 * What a block is to a survey, by its id alone. It knows nothing of the game. What no list has is built: a new kind of
 * rock that shows up as a building is noticed, a building that shows up as rock is not.
 */
public final class Nature {
	private Nature() {}

	/** What holds the land up, and what grows or lies on it. Neither is there for air, which is 0. */
	public static final int GROUND = 1, PLANT = 2;
	/** Made by somebody, or by the game as they would, such as a village. */
	public static final int BUILT = 4;
	/** Fluids; a block may stand in one. Ice is water when there is water under it. */
	public static final int WATER = 8, LAVA = 16, ICE = 32;
	/** Built, but flat on the land: fields, paths and rails. They would tie all the houses along them into one. */
	public static final int FIELD = 64;
	/** Worth telling of: it holds things, or somebody works or sleeps there. */
	public static final int NOTABLE = 128;

	private static final Set<String> AIR = words("air cave_air void_air light structure_void");

	private static final Set<String> OVERWORLD = words("""
		stone granite diorite andesite tuff deepslate calcite dripstone_block smooth_basalt sulfur potent_sulfur cinnabar bedrock magma_block
		dirt coarse_dirt rooted_dirt grass_block podzol mycelium mud muddy_mangrove_roots moss_block pale_moss_block clay
		sand red_sand gravel suspicious_sand suspicious_gravel sandstone red_sandstone
		terracotta white_terracotta yellow_terracotta orange_terracotta red_terracotta brown_terracotta light_gray_terracotta
		snow_block powder_snow packed_ice blue_ice amethyst_block budding_amethyst infested_stone infested_deepslate sculk sculk_catalyst
		coal_ore copper_ore diamond_ore emerald_ore gold_ore iron_ore lapis_ore redstone_ore raw_copper_block raw_iron_block
		deepslate_coal_ore deepslate_copper_ore deepslate_diamond_ore deepslate_emerald_ore deepslate_gold_ore deepslate_iron_ore
		deepslate_lapis_ore deepslate_redstone_ore
		tube_coral_block brain_coral_block bubble_coral_block fire_coral_block horn_coral_block
		dead_tube_coral_block dead_brain_coral_block dead_bubble_coral_block dead_fire_coral_block dead_horn_coral_block""");

	private static final Set<String> NETHER = words("""
		netherrack crimson_nylium warped_nylium soul_sand soul_soil basalt blackstone gravel magma_block bone_block glowstone bedrock
		nether_gold_ore nether_quartz_ore ancient_debris""");

	private static final Set<String> END = words("end_stone obsidian bedrock");

	private static final Set<String> PLANTS = words("""
		short_grass tall_grass fern large_fern short_dry_grass tall_dry_grass dead_bush bush firefly_bush red_shrub leaf_litter
		dandelion golden_dandelion poppy blue_orchid allium azure_bluet red_tulip orange_tulip white_tulip pink_tulip oxeye_daisy cornflower
		lily_of_the_valley wither_rose sunflower lilac rose_bush peony torchflower pitcher_plant open_eyeblossom closed_eyeblossom
		wildflowers pink_petals cactus_flower spore_blossom
		mangrove_propagule azalea flowering_azalea mangrove_roots bamboo bamboo_sapling cactus sugar_cane sweet_berry_bush cocoa
		pumpkin melon brown_mushroom red_mushroom brown_mushroom_block red_mushroom_block mushroom_stem shelf_mushroom
		vine cave_vines cave_vines_plant glow_lichen hanging_roots moss_carpet pale_moss_carpet pale_hanging_moss resin_clump creaking_heart
		big_dripleaf big_dripleaf_stem small_dripleaf lily_pad seagrass tall_seagrass kelp kelp_plant sea_pickle frogspawn turtle_egg
		bee_nest cobweb snow fire soul_fire pointed_dripstone sulfur_spike icicle ice_crystal sculk_vein sculk_sensor sculk_shrieker
		small_amethyst_bud medium_amethyst_bud large_amethyst_bud amethyst_cluster
		crimson_fungus warped_fungus crimson_roots warped_roots nether_sprouts weeping_vines weeping_vines_plant twisting_vines
		twisting_vines_plant crimson_stem warped_stem nether_wart_block warped_wart_block shroomlight dried_ghast
		chorus_plant chorus_flower""");

	private static final Set<String> CROPS = words("wheat carrots potatoes beetroots melon_stem pumpkin_stem attached_melon_stem attached_pumpkin_stem torchflower_crop pitcher_crop nether_wart");

	private static final Set<String> USEFUL = words("""
		chest trapped_chest ender_chest barrel shulker_box hopper dropper dispenser crafter decorated_pot chiseled_bookshelf
		furnace blast_furnace smoker campfire soul_campfire brewing_stand cauldron water_cauldron lava_cauldron powder_snow_cauldron
		crafting_table lectern loom stonecutter grindstone smithing_table cartography_table fletching_table composter enchanting_table
		anvil chipped_anvil damaged_anvil beehive bell beacon conduit lodestone respawn_anchor jukebox
		spawner trial_spawner vault nether_portal end_portal end_portal_frame end_gateway tnt command_block chain_command_block repeating_command_block""");

	/**
	 * @param id without {@code minecraft:} and without properties
	 * @param dimension such as {@code the_nether}: blackstone is rock there and was brought to anywhere else. In one that
	 * is not the game's own, all rock is natural.
	 */
	public static int of(String id, String dimension) {
		if (AIR.contains(id)) return 0;
		switch (id) {
			case "water", "bubble_column" -> { return WATER; }
			case "lava" -> { return LAVA; }
			case "ice", "frosted_ice", "brittle_ice" -> { return ICE; }
			case "farmland", "dirt_path" -> { return BUILT | FIELD | GROUND; }
			default -> {}
		}
		if (id.equals("rail") || id.endsWith("_rail")) return BUILT | FIELD | NOTABLE;
		if (CROPS.contains(id)) return BUILT | FIELD;
		if (rock(id, dimension)) return GROUND;
		if (PLANTS.contains(id) || grows(id)) return PLANT;
		return USEFUL.contains(id) || id.endsWith("_chest") || id.endsWith("_shulker_box") || id.endsWith("_bed") || id.endsWith("_sign") ? BUILT | NOTABLE : BUILT;
	}

	private static boolean rock(String id, String dimension) {
		return switch (dimension) {
			case "overworld" -> OVERWORLD.contains(id);
			case "the_nether" -> NETHER.contains(id);
			case "the_end" -> END.contains(id);
			default -> OVERWORLD.contains(id) || NETHER.contains(id) || END.contains(id);
		};
	}

	/** Kinds that there are many of, one for each tree or coral. */
	private static boolean grows(String id) {
		return id.endsWith("_leaves") || id.endsWith("_log") && !id.startsWith("stripped_") || id.endsWith("_sapling") && !id.startsWith("potted_")
			|| id.endsWith("_coral") || id.endsWith("_coral_fan") || id.endsWith("_coral_wall_fan");
	}

	/** All ids in the lists, so that a test can look for them in the game. */
	public static Set<String> named() {
		Set<String> all = new HashSet<>();
		for (Set<String> each : java.util.List.of(AIR, OVERWORLD, NETHER, END, PLANTS, CROPS, USEFUL)) all.addAll(each);
		return all;
	}

	private static Set<String> words(String text) {
		return Set.of(text.strip().split("\\s+"));
	}
}
