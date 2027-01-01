# Floor Plans & Contributor Distribution

This folder contains the 1973 architectural blueprints for **Halcyon Vale Castle Hotel** (see [floor_plans.md](./floor_plans.md)) and the 7-member floor rendering assignment.


floor 3 done

## 7-Member Floor Distribution

| Member | Laptop Config | Assigned Floor / Role |
| :- | :--- | :--- |
| **Member 1** | Ryzen 7 7th gen, 16GB RAM, RTX 3050 | **Ground Floor (`A-101_ground_floor.jpg`)** |
| **Member 2** | i5 11th gen, 8GB RAM, RTX 2050 | **Basement 1 (`A-105_basement_1.jpg`)** |
| **Member 3** | i5 13th gen, 16GB RAM, Intel Iris | **Third Floor (`A-104_third_floor.jpg`)** |
| **Member 4** | Apple M1, 8GB RAM | **Second Floor (`A-103_second_floor.jpg`)** |
| **Member 5** | i5 6th gen, 8GB RAM | **First Floor (`A-102_first_floor.jpg`)** |
| **Member 6** | i3 6th gen, 4GB RAM, 2GB AMD Radeon graphics | **Basement 2 (`A-106_basement_2.jpg`)** |
| **Member 7** | i5 12th gen, 16GB RAM, RTX 3050 | **Shared Hero Assets, Exterior & Morvath Chapel, Lightmap Baking & .glb Assembly** |

---

## Step-by-Step: Connect Blender to Antigravity & Render a 3D Floor from the Floor Plan

### Part 1 — Prerequisites (All Free)

1. **Install Blender** (free, open-source from [blender.org](https://www.blender.org/download/)):
   - Recommended: **Blender 4.2 LTS** (for RTX 3050 / RTX 2050 / M1 / i5 laptops).
   - For low-RAM laptops (`4GB`), **Blender 3.6 LTS** uses slightly less memory.
2. **Download your assigned blueprint image** from this folder (`A-101`–`A-106`).
3. **Install `uv`** (only needed if using Manual MCP Setup in Part 2B):
   - **Windows (PowerShell):**
     ```powershell
     irm https://astral.sh/uv/install.sh | iex
     ```
     *(or `winget install --id=astral-sh.uv -e`)*
   - **macOS / Linux:**
     ```bash
     curl -LsSf https://astral.sh/uv/install.sh | sh
     ```

---

### Part 2 — Connect Blender to Antigravity

#### Option A — Official Blender Plugin (Recommended & Easiest)
1. Open **Antigravity**.
2. Open the **Plugins Manager** / **Agent Marketplace**.
3. Search for **`Blender`** (the official Blender Lab MCP plugin: `antigravity-plugins-official/plugin/blender`).
4. Click **Install** / **Enable** and follow the prompt to connect to your local Blender MCP server.
5. Restart Antigravity if prompted.

#### Option B — Manual `mcp_config.json` Setup (with `mcp-for-blender`)
1. **Install the Blender companion add-on** from your terminal:
   ```bash
   uvx mcp-for-blender install-addon
   ```
   *(Or run `uvx mcp-for-blender setup` to auto-configure supported MCP clients and the add-on.)*
2. **Enable the add-on inside Blender:**
   - Open Blender → **Edit → Preferences → Add-ons**.
   - Search for **`MCP for Blender`** and check the box to **Enable** it.
   - In the 3D Viewport, press **`N`** to open the right-hand sidebar, select the **MCP for Blender** tab, and click **Start Server** (default port `9876`).
3. **Add Blender to Antigravity's `mcp_config.json`:**
   - File path:
     - **Windows:** `%USERPROFILE%\.gemini\config\mcp_config.json`
     - **macOS / Linux:** `~/.gemini/config/mcp_config.json`
   - *(In the Antigravity IDE, you can also open it via the Agent panel menu → **Manage MCP Servers → View raw config**.)*
   - Add this entry under `"mcpServers"`:
     ```json
     {
       "mcpServers": {
         "blender": {
           "command": "uvx",
           "args": ["mcp-for-blender"]
         }
       }
     }
     ```
   - **Windows/macOS path fix:** If Antigravity shows `spawn uvx ENOENT`, replace `"uvx"` with the full path returned by `where uvx` (Windows) or `which uvx` (macOS/Linux), e.g. `"C:\\Users\\YourName\\.local\\bin\\uvx.exe"`.
4. **Restart Antigravity** completely so the new Blender MCP tools load into the agent.

---

### Part 3 — Verify the Connection

1. Keep Blender open with the **MCP server running** (`N` sidebar → **Start Server**).
2. In Antigravity chat, send a quick test prompt:
   > *"List all objects currently in the active Blender scene and remove the default Cube."*
3. Confirm the default Cube disappears in Blender. You are now connected!

---

### Part 4 — Generate a Detailed 3D Floor from Your Blueprint

Work in **small, verifiable stages** instead of one giant prompt—results are much cleaner and stay synchronized across the team.

#### Step 1: Set Up Unit Scale & Reference Blueprint Plane
Prompt Antigravity:
> *"Set Blender scene units to Metric (meters). Create a flat reference plane at `z = 0` facing up with my floor plan image `A-101_ground_floor.jpg` (replace with your file), scaled to `48m` wide × `30m` deep, centered on `(0, 0, 0)`. Align the North-Center Grand Stair core and the 4 corner turrets cleanly, put the plane in a locked collection called `REFERENCE_PLAN`, and switch to Top Orthographic view."*

*(Keep the exact same `48m × 30m` footprint and stair/lift core coordinates across all 6 members so every floor stacks perfectly!)*

#### Step 2: Block Out Core Architecture (Walls, Turrets, Floors, Stairs & Lifts)
Prompt Antigravity:
> *"Using the locked floor plan plane as a guide, build the main shell inside a collection called `ARCHITECTURE`:
> - Exterior castle stone walls (`0.6m` thick) and 4 circular corner turrets with arched window openings.
> - Interior partition walls (`0.25m` thick) matching every room and corridor on the plan, with doorway openings (`1.2m` wide single doors, `2.2m` wide double doors, `2.6m` high).
> - North-Center Grand Staircase shaft, East/West Service Stairs, and the 3-lift masonry core.
> - Separate floor slab and ceiling slab at floor-to-floor height (`4.2m` for Ground Floor, `3.4m` for 1F/2F/3F/B1, `3.0m` for B2).
> Name every wall mesh `COL_wall_*` and every door opening `DOOR_*` so collisions can be exported cleanly."*

Inspect in Blender (Top + Perspective view) and fix any misaligned doorway or wall before moving on.

#### Step 3: Add Detailed Rooms, Furniture & Props (Modular Kit)
- Build **1 template room/module** first and duplicate with **linked duplicates (`Alt+D`)** for repeating items (chairs, beds, lamps, pillars, shelving, parking bays).
- Prompt Antigravity room-by-room inside a `PROPS` collection:
  > *"Populate the [Lobby / Dining Hall / Guestroom Template / Kitchen / Parking Garage] matching the 1970s luxury haunted castle hotel blueprint. Keep geometry game-ready (low-to-mid poly, beveled edges) and use linked duplicates for repeated chairs, lamps, tables, and beds. Group props clearly by room name."*

#### Step 4: Apply Free CC0 PBR Materials & 1970s Atmosphere
1. Download free CC0 PBR textures (`1K` for props/4GB–8GB laptops, `2K` max for hero walls/floors) from [Poly Haven](https://polyhaven.com/) or [ambientCG](https://ambientcg.com/).
2. Prompt Antigravity to assign Principled BSDF materials (`Base Color`, `Roughness`, `Normal`) to matching surfaces:
   - Checkerboard veined marble, aged mahogany wainscoting, faded 1970s damask wallpaper, plush patterned carpet, damp basement stone/concrete, tarnished brass lifts, stainless-steel kitchen counters.
3. Add 1970s horror details (subtle dust/grime overlays, slightly skewed frames, decals in Photopea/Krita, handprints & salt circle in **Room 217**).

#### Step 5: Set Up Lighting & Bake Lightmaps (for Real-Time Game Speed)
1. Place warm amber sconces/chandeliers, cool moonlight at arched windows, and harsher flickering fluorescents in **B1/B2**.
2. Create a second UV channel (`LightmapUV`) on static architecture meshes and bake **Cycles Diffuse Indirect + AO lightmaps** (1024–2048px):
   - **RTX 3050 / RTX 2050:** Enable **Cycles → GPU Compute → OptiX** (bakes in ~2–5 minutes).
   - **Apple M1:** Enable **Cycles → GPU Compute → Metal**.
   - **i3 / i5 (no RTX):** Work in **Solid / Material Preview** mode only and send your `.blend` file via Google Drive to **Member 1 (RTX 3050)** to run the final Cycles lightmap bake!

#### Step 6: Produce a Preview Render & Export for the Game
1. **Preview Render** (save a screenshot/render to verify the look):
   > *"Place cameras inside the main lobby/corridor/room at human eye height (`1.65m`, `28mm` lens), render a 1280×720 preview PNG in EEVEE (or Cycles with Denoising), and save it for team review."*
2. **Export Game-Ready `.glb`:**
   - Hide `REFERENCE_PLAN`.
   - Select `ARCHITECTURE` + `PROPS` → **File → Export → glTF 2.0 (`.glb`)** with **Apply Modifiers** enabled and **Y-Up** checked (Three.js default).
3. **Compress before committing to GitHub** (keeps repo small and browser FPS fast):
   ```bash
   npx @gltf-transform/cli optimize floor_raw.glb floor_optimized.glb --compress draco --texture-compress webp --texture-size 1024
   ```
4. **Export collision coordinates** (`COL_wall_*`, `DOOR_*`, `ZONE_*`) to a matching JSON layout file in `packages/shared/src/` so server collision and Three.js visuals stay 100% synced.

---
## IMPORTANT ##
AFTER GENERATING THE FLOOR SAVE IT IN THE FORMAT: floor_name_v1.glb AND PUSH IT IN THIS FOLDER.

DO NOT PUSH TO BACKEND DIRECTLY

---

## Expected Output

Example renders/views from **Third Floor (`A-104`)** showing the expected quality, layout, lighting, and interior detail in Blender:

### 1. Exterior Front View (with Ceiling Slab)
![Expected Output — Exterior Front View](./expected_output_1_exterior.jpg)

### 2. Cutaway Overhead Layout View
![Expected Output — Cutaway Overhead Layout View](./expected_output_2_cutaway.jpg)

### 3. Suite Interior View
![Expected Output — Suite Interior View](./expected_output_3_suite.jpg)

### 4. Corridor View
![Expected Output — Corridor View](./expected_output_4_corridor.jpg)

### 5. Upper Gallery & Grand Stairs Landing View
![Expected Output — Upper Gallery View](./expected_output_5_gallery.jpg)


---

## IMPORTANT KEYWORDS TO USE WHILE ADDING DETAILS TO THE FLOOR AND FURNITURE:

   a. make the furniture photscanned assets, add textures to all the furniture
   
   b. folds and wrinkles on the surface of sofa and beds, some of them torn
   
   c. make the furniture look old, dusty 
   
   d. add lights, reflections and shadows
   
   e. add blood stains 

---

## FURTHER STEPS

- ### Ask antigravity to save a glb file of the rendered model in your desktop
- ### do not forget to save a .blend file in your pc as well
- fork the existing repository: https://github.com/SmoothnOperator/Horror-Game
- push ask antigravity to push .glb file to your forked repository
- create a pull request to https://github.com/SmoothnOperator/Horror-Game main branch of your updated forked repository
- ### do not directly push even if you have access

---
