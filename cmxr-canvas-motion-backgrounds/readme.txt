=== CMXR — Canvas Motion Backgrounds ===
Contributors: expoxr
Tags: motion ui, animated background, interactive background, background animation
Requires at least: 6.0
Tested up to: 7.2
Stable tag: 1.4.0
Requires PHP: 7.4
License: GPL-2.0-or-later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Create animated and interactive backgrounds with a visual editor, floating shapes and mouse effects. Works with Elementor, Gutenberg and any theme.

== Description ==

**Bring your WordPress website to life with animated and interactive backgrounds.**

CMXR is a lightweight visual background animation builder for WordPress. Create floating orbs, organic blobs, animated shapes, and interactive mouse-responsive effects without writing JavaScript or CSS.

Transform hero sections, landing pages, headers, portfolios, and content sections into dynamic visual experiences using an intuitive visual editor with real-time canvas preview.

CMXR works with Elementor, Gutenberg, Divi, and any WordPress theme. Simply create an animation, assign a CSS ID to your desired section, and bring your website to life.

= Create stunning animated backgrounds =

* Animated hero section backgrounds
* Interactive mouse-responsive backgrounds
* Floating orbs and glowing shapes
* Animated gradients and abstract motion effects
* Organic blob and geometric animations
* Mouse parallax and cursor interaction effects
* Dynamic backgrounds for landing pages and portfolios
* Lightweight alternatives to video backgrounds

= Visual background animation builder =

* **Visual configurator** — intuitive three-panel editor with live canvas preview, shape customization, color controls, and real-time animation feedback
* **Drag-to-reorder layers** — easily arrange shapes and control their stacking order
* **Layer badges** — identify the stacking position of each shape at a glance (1 = topmost)
* **6 animation types** — Drift, Orbit, Pulse, Wave, Fixed, and Figure-8 (Lissajous)
* **Interactive mouse effects** — make your background respond to cursor movement with Parallax, Repel, and Attract modes, or disable interactivity completely
* **Flexible anchor positioning** — position animations using a 3×3 anchor system, from top-left to bottom-right, with extended positioning ranges for large and 4K displays
* **Responsive sizing and positioning** — use %, px, vw, or vh, with automatic value conversion when switching units
* **12 customizable shapes** — create unique compositions with Soft Orbs (Circle, Double, Triple, Blob, Outline, Ring), Geometry (Box, Box Outline, Capsule, Capsule Outline), and Lines (Line, Wave Line)
* **Advanced blend modes** — Screen, Normal, Multiply, Overlay, Lighten, and Hard-Light
* **Multi-layer animations** — combine up to 20 shapes per animation to create complex visual effects
* **REST API** — programmatic control over animation configurations for developers and custom integrations

= Animated backgrounds for Elementor, Gutenberg, and Divi =

CMXR is designed to work independently of your WordPress theme or page builder.

* **Elementor** — add animated and interactive backgrounds to sections and containers
* **Gutenberg** — enhance WordPress blocks, groups, and cover sections with dynamic background effects
* **Divi** — create animated backgrounds for sections, rows, and modules
* **Custom WordPress themes** — attach animations to any compatible HTML element using a CSS ID

No dedicated widget, block, or page builder extension is required.

= Lightweight and performance-focused =

CMXR uses an HTML5 Canvas rendering engine written in vanilla JavaScript, with zero frontend library dependencies.

Unlike video backgrounds or solutions that rely on additional animation libraries, CMXR renders animations directly in the browser.

* **Zero frontend dependencies** — no additional animation libraries required
* **Off-screen animation pausing** — automatically pauses animations outside the visible viewport using IntersectionObserver
* **Reduced-motion support** — respects the browser's `prefers-reduced-motion` accessibility setting
* **Optimized canvas resolution** — configurable device pixel ratio (DPR) cap to control rendering overhead on HiDPI and 4K displays
* **Responsive animations** — flexible sizing and positioning for different screen sizes
* **Background-only rendering** — animations sit behind your content without replacing your existing page layout

= Built for designers and developers =

Whether you are a web designer, WordPress developer, agency, or website owner, CMXR gives you the flexibility to create modern motion UI experiences directly from the WordPress dashboard.

Build interactive backgrounds without coding, or use the REST API and advanced configuration options to integrate canvas animations into your own development workflows.

== Installation ==

= From the WordPress Plugin Directory =

1. Go to **Plugins > Add New** in your WordPress dashboard.
2. Search for **CMXR**.
3. Click **Install Now**.
4. Activate the plugin.

= From ZIP =

1. Download the CMXR plugin ZIP file.
2. Go to **Plugins > Add New > Upload Plugin**.
3. Upload the ZIP file and click **Install Now**.
4. Activate the plugin.

= Manual Installation =

1. Extract the `cmxr-canvas-motion-backgrounds` folder.
2. Upload the folder to `/wp-content/plugins/`.
3. Go to **Plugins** in your WordPress dashboard.
4. Activate CMXR.

= Create your first animated background =

1. Go to **CMXR > New Animation** in the WordPress dashboard.
2. Add shapes and customize their colors, sizes, positions, and animation types.
3. Configure interactive mouse effects if desired.
4. Preview your animated background in real time.
5. Save your animation and ensure it is active.
6. Copy the **Animation ID** (e.g., `hero-bg`).
7. Add the Animation ID as a CSS ID to your desired section, container, block, or HTML element.
8. View your website. CMXR automatically renders the animation behind your content.

== Frequently Asked Questions ==

= How do I add an animated background to WordPress? =

Install and activate CMXR, create a new animation using the visual background editor, and assign its Animation ID as a CSS ID to your desired section or element. The animated background will render automatically behind your content.

= Does CMXR require Elementor? =

No. CMXR works independently of Elementor and is compatible with Gutenberg, Divi, custom WordPress themes, and other page builders that support custom CSS IDs.

= How do I create an animated background in Elementor? =

Create an animation in CMXR and copy its Animation ID. In Elementor, select your section or container, open the **Advanced** tab, and enter the Animation ID in the **CSS ID** field.

Save your page and the animated background will appear automatically.

= Do I need Elementor Pro? =

No. CMXR works with both Elementor Free and Elementor Pro. No additional Elementor extensions or widgets are required.

= Can I add animated backgrounds to Gutenberg blocks? =

Yes. Select a compatible block, such as a Group or Cover block, open its advanced settings, and enter the CMXR Animation ID in the **HTML anchor** field.

= Can I create an animated hero section? =

Yes. CMXR is ideal for creating animated hero backgrounds, landing page headers, and dynamic content sections. Combine floating orbs, geometric shapes, gradients, and interactive mouse effects to create a unique visual experience.

= Can I create interactive backgrounds that react to mouse movement? =

Yes. CMXR includes three interactive mouse effects:

* **Parallax** — shapes respond to cursor movement with a dynamic depth effect.
* **Repel** — shapes move away from the cursor.
* **Attract** — shapes move toward the cursor.

Interactivity can also be disabled for non-interactive animated backgrounds.

= Can I create animated gradient backgrounds? =

Yes. Combine soft orbs, overlapping shapes, colors, and blend modes to create dynamic gradient backgrounds, glowing effects, and abstract motion compositions.

= Can I use CMXR instead of a video background? =

Yes. CMXR renders animated backgrounds directly using HTML5 Canvas instead of loading video files. It is an alternative for websites that want abstract motion effects without relying on background videos.

= Do I need coding knowledge to create animations? =

No. The visual configurator allows you to create, customize, and manage animated backgrounds without writing JavaScript or CSS. You only need to assign a CSS ID to your target element.

= How do I control which shape appears on top? =

Drag shapes in the configurator's left sidebar to change their stacking order. The shape at the top of the list renders above all others. Layer badges display the stacking position of each shape.

= Can I have multiple animated backgrounds on one page? =

Yes. Each animation targets a unique CSS ID, allowing you to display different animated backgrounds across multiple sections of the same page.

For optimal performance, consider the number and complexity of simultaneously visible animations.

= Are CMXR animated backgrounds responsive? =

Yes. CMXR supports responsive sizing and positioning using percentages, pixels, viewport width (vw), and viewport height (vh). The flexible anchor system helps you position shapes across different screen sizes.

= Does CMXR affect website performance? =

CMXR is designed with performance in mind. The lightweight vanilla JavaScript engine has zero frontend library dependencies and automatically pauses animations when their target elements are outside the visible viewport.

The configurable device pixel ratio cap also helps control canvas resolution and rendering overhead on high-resolution displays.

Actual performance depends on the number of shapes, canvas dimensions, animation complexity, and the visitor's device.

= Does CMXR support accessibility and reduced motion? =

Yes. CMXR respects the browser's `prefers-reduced-motion` setting, helping accommodate visitors who prefer reduced motion effects.

= Is there a limit on shapes per animation? =

Each animation supports up to 20 shapes. You can combine different shapes, animation types, colors, and blend modes within a single composition.

= Does CMXR provide a REST API? =

Yes. CMXR includes a REST API that allows developers to manage animation configurations programmatically and integrate the plugin into custom applications and workflows.

= Why is my animated background not showing? =

1. Verify that an Animation ID is configured in the visual editor.
2. Confirm that the animation is set to **Active** in the CMXR dashboard.
3. Ensure that the CSS ID on your target element exactly matches the Animation ID (case-sensitive).
4. Confirm that the target element is visible and has sufficient dimensions.
5. Clear your WordPress and browser caches if necessary.
6. Enable **Debug Mode** in **CMXR > Settings**, then open **CMXR > Debug** to check registered animations and asset URLs.

== Screenshots ==

1. CMXR Dashboard
2. New Animation Dashboard
3. Settings Page
4. New Animation — different shapes
5. Different color styling for shapes
6. Different color animation styling for shapes
7. Different shapes with easy blur, opacity, size, and position controls
8. Different shape animation styles

== Changelog ==

= 1.4.0 =
* Debug Mode is now the only switch for console logging and the Debug page; WP_DEBUG and SCRIPT_DEBUG no longer enable them.
* Security: duplicating an animation no longer publishes it for users who cannot publish. Copies are created inactive.
* New admin menu icon in the WordPress 7.2 icon style.
* CMXR screens hide other notices with CSS instead of removing other plugins' notice hooks.
* Fixed the cached front-end config not refreshing when an animation's config meta is deleted.
* Tested with WordPress 7.2.

= 1.3.1 =
* Fixed Firefox blur and blend rendering by compositing bounded cached sprites without canvas filters on the visible canvas.
* Added adaptive 60/45/30 FPS quality, DPR and canvas-pixel budgets, resize coalescing, and lifecycle recovery.
* Improved Safari performance and scheduler isolation for pages with many animated elements.
* Fixed zero interaction values, procedural DPR handling, preview rebuilds, admin request races, REST errors, and object permissions.
* Added graceful fallbacks for unavailable animation, observer, filter, blend, and Canvas APIs.
* Fixed a dead Export button on the Debug screen and a missing "Settings saved." confirmation.
* Fixed fatal errors on PHP 8 when importing or duplicating an animation with malformed configuration data.
* Fixed animations continuing to render on the front end for up to an hour after being trashed or unpublished.
* Fixed pacing on high-refresh displays: 144Hz and 90Hz screens rendered at 48 and 45 FPS while targeting 60.
* Fixed pointer smoothing slowing down when the adaptive quality ladder dropped the frame rate, and reduced stepping in animated blob, wave-line, and gradient shapes.
* Raised the maximum global Speed from 5 to 10, enforced the 20-shape limit in the editor, and fixed shape ID collisions for shapes added in the same millisecond.
* Reduced per-frame work: cached gradients and viewport reads, and removed duplicate renders while dragging editor sliders.

= 1.3.0 =
* Added a per-animation Anchor point (3x3 grid) so shape positions can be measured from any corner or edge of the container; defaults to top-left so existing animations are unchanged.
* Anchor-dependent px position range: a shape axis anchored to center spans ±2000px (full-4K travel, slider centered on 0), while an edge-anchored axis is limited to ±500px. Switching the anchor re-ranges the sliders and clamps px values into the new range.
* Added an "Off" option to the Interaction mode selector.
* Position X/Y can now be negative, letting shapes sit partly off the container edge (works with any anchor).
* Fixed px position being clamped to 100 on save; px positions now persist up to the configured range.
* Fixed vw/vh units resolving against the browser window in the editor; preview now uses the device frame and the frontend reflows on window resize.
* Fixed the live preview drifting from saved values after save, which previously required a page reload.
* Unit switches now auto-convert the value so shapes keep their visual size and position.
* Removed duplicated dead preview render loops; the shared renderer is now the single rendering path.

= 1.2.1 =
Minor fixes and improvements.

= 1.2.0 =
* Added ExpoXR Orb Flow and Orb Flow Interactive templates.
* Added versioned template configs, template REST routes, and shared renderer lifecycle.
* Added template library, procedural editor, deterministic seeds, responsive counts, and reduced-motion previews.

= 1.1.0 =
* Fixed orb size in px units being silently clamped to 200px on save, causing frontend shape size to ignore the configured px width/height.

= 1.0.1 =
* Fixed WordPress admin footer overlap on CMXR admin screens and configurator columns.
* Removed obsolete pre-release interactivity migration code.
* Added GPL-2.0 license file and translation template for publishing readiness.

= 1.0.0 =
* Initial release
* Canvas-based motion backgrounds with 6 animation types
* Visual 3-panel configurator with live preview
* Drag-to-reorder shape layers with layer number badges
* Layer ordering: top of list = visually on top on canvas
* Interactivity: Parallax, Repel, Attract
* 12 shapes: Circle, Double, Triple, Blob, Outline, Ring, Box, Box Outline, Capsule, Capsule Outline, Line, Wave Line
* 6 blend modes
* REST API for full programmatic control
* Duplicate, toggle-active, preview modal on dashboard
* Consistent admin UI across all pages (Settings, Debug, Configurator)
* Debug page with system info and config inspection
* Performance: IntersectionObserver pause, DPR cap, reduced-motion support
* WordPress 6.0+ and PHP 7.4+ compatible

== Upgrade Notice ==

= 1.4.0 =
Console debug output is now controlled only by the plugin's Debug Mode setting. Duplicated animations are created inactive, and as drafts for users who cannot publish. No migration steps required.

= 1.3.1 =
Improves Firefox and Safari rendering, performance, lifecycle reliability, and WordPress error handling. No migration or manual steps are required.

= 1.3.0 =
Adds a per-animation anchor point and an Interaction "Off" option, and fixes px/vw/vh sizing and positioning. Existing animations are unchanged (they use the top-left anchor). No manual upgrade steps required.

= 1.2.0 =
Adds reusable Orb templates while preserving existing layered-shape animations.

= 1.1.0 =
Fixes px-unit orb sizing on the frontend. No manual upgrade steps required.

= 1.0.1 =
Fixes admin footer layout overlap and removes obsolete pre-release migration code. No manual upgrade steps required.

= 1.0.0 =
Initial release — no upgrade steps required.
