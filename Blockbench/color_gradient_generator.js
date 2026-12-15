
let gradient_action;
let gradient_dialog;
let lastSettings = null;

// Convert a HEX color into RGB values
function hexToRgb(hex) {
    hex = String(hex || "#3979C5").replace("#", "");

    if (hex.length === 3) {
        hex = hex.split("").map(c => c + c).join("");
    }

    if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
        hex = "3979C5";
    }

    return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16)
    ];
}

// Convert sRGB values into linear RGB
function toLinear(value) {
    value /= 255;

    return value <= 0.04045
        ? value / 12.92
        : Math.pow((value + 0.055) / 1.055, 2.4);
}

// Convert RGB into OKLab
function rgbToOKLab(rgb) {
    const [r, g, b] = rgb.map(toLinear);

    const l = Math.cbrt(
        0.4122214708 * r +
        0.5363325363 * g +
        0.0514459929 * b
    );

    const m = Math.cbrt(
        0.2119034982 * r +
        0.6806995451 * g +
        0.1073969566 * b
    );

    const s = Math.cbrt(
        0.0883024619 * r +
        0.2817188376 * g +
        0.6299787005 * b
    );

    return {
        L: 0.2104542553 * l +
           0.793617785 * m -
           0.0040720468 * s,

        a: 1.9779984951 * l -
           2.428592205 * m +
           0.4505937099 * s,

        b: 0.0259040371 * l +
           0.7827717662 * m -
           0.808675766 * s
    };
}

// Convert OKLab back into HEX
function oklabToHex(L, a, b) {

    function convert(chromaScale) {
        const ca = a * chromaScale;
        const cb = b * chromaScale;

        const l = Math.pow(
            L + 0.3963377774 * ca + 0.2158037573 * cb, 3
        );

        const m = Math.pow(
            L - 0.1055613458 * ca - 0.0638541728 * cb, 3
        );

        const s = Math.pow(
            L - 0.0894841775 * ca - 1.291485548 * cb, 3
        );

        return [
            4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
        ];
    }

    // Reduce chroma when needed to keep the color
    // inside the displayable RGB range.
    let low = 0;
    let high = 1;
    let rgb = convert(1);

    if (rgb.some(v => v < 0 || v > 1)) {
        for (let i = 0; i < 16; i++) {
            const mid = (low + high) / 2;
            const test = convert(mid);

            if (test.every(v => v >= 0 && v <= 1)) {
                low = mid;
                rgb = test;
            } else {
                high = mid;
            }
        }
    }

    function gamma(value) {
        value = Math.max(0, Math.min(1, value));

        return value <= 0.0031308
            ? value * 12.92
            : 1.055 * Math.pow(value, 1 / 2.4) - 0.055;
    }

    return "#" + rgb.map(value => {
        return Math.round(gamma(value) * 255)
            .toString(16)
            .padStart(2, "0");
    }).join("").toUpperCase();
}

// Generate cool shadows and warm highlights
function generateGradient(settings) {

    const count = Math.max(
        3, Math.min(32, Number(settings.shade_count) || 7)
    );

    let dark = Math.max(
        0, Number(settings.dark_range) || 0
    ) / 100;

    let light = Math.max(
        0, Number(settings.light_range) || 0
    ) / 100;

    // Temperature strength
    const temperature = Math.max(
        0,
        Math.min(
            20,
            Number(settings.temperature_range ?? 8)
        )
    ) / 100;

    const originalRgb = hexToRgb(settings.starting_color);

    const base = rgbToOKLab(originalRgb);

    // Preserve the original HEX color
    const originalHex = "#" + originalRgb.map(value =>
        value.toString(16).padStart(2, "0")
    ).join("").toUpperCase();

    // Available lightness
    const roomDark = Math.max(0, base.L);
    const roomLight = Math.max(0, 1 - base.L);

    // Redistribute unavailable lightness
    if (light > roomLight) {
        dark += light - roomLight;
        light = roomLight;
    }

    if (dark > roomDark) {
        light += dark - roomDark;
        dark = roomDark;
    }

    // Position the original color
    const total = dark + light;

    const middle = total === 0
        ? Math.floor(count / 2)
        : Math.round((count - 1) * dark / total);

    return Array.from({ length: count }, (_, i) => {

        let offset = 0;
        let temperatureAmount = 0;
        let temperatureDirection = 0;

        // COOL SHADOWS
        if (i < middle) {

            temperatureAmount = (middle - i) /
                Math.max(1, middle);

            offset = -dark * temperatureAmount;

            temperatureDirection = -1;
        }

        // WARM HIGHLIGHTS
        else if (i > middle) {

            temperatureAmount = (i - middle) /
                Math.max(1, count - 1 - middle);

            offset = light * temperatureAmount;

            temperatureDirection = 1;
        }

        // Preserve original color exactly
        else {
            return originalHex;
        }

        // Adjust brightness
        const L = Math.max(
            0, Math.min(1, base.L + offset)
        );

        // Adjust temperature
        // Cool: shift toward blue and green
        // Warm: shift toward yellow and red
        const a = base.a +
            temperature * temperatureAmount *
            temperatureDirection * 0.18;

        const b = base.b +
            temperature * temperatureAmount *
            temperatureDirection;

        return oklabToHex(L, a, b);
    });
}

// Update the preview window
function updateGradientPreview(settings) {
    if (!gradient_dialog) return;

    const preview = gradient_dialog.object.querySelector(
        "#gradient-preview-swatches"
    );

    if (!preview) return;

    const colors = generateGradient(settings);

    preview.innerHTML = colors.map((color, index) => `
        <div
            title="${color}"
            style="
                flex: 1;
                min-width: 0;
                height: 34px;
                background: ${color};
                border-radius: 4px;
                border: 1px solid rgba(255,255,255,0.12);
            ">
        </div>
    `).join("");
}

Plugin.register("color_gradient_generator", {
    title: "Color Gradient Generator",
    author: "Quincy",
    description: "Generate color gradients with cool shadows and warm highlights.",
    icon: "palette",
    version: "1.2.0",
    min_version: "4.8.0",
    variant: "both",

    onload() {

        gradient_dialog = new Dialog({
            id: "color_gradient_generator_dialog",
            title: "Color Gradient Generator",
            width: 420,

            form: {
                starting_color: {
                    label: "Starting Color",
                    type: "color",
                    value: "#3979C5"
                },

                shade_count: {
                    label: "Number of Shades",
                    type: "number",
                    value: 7,
                    min: 3,
                    max: 32,
                    step: 1
                },

                dark_range: {
                    label: "Dark Range",
                    type: "range",
                    value: 15,
                    min: 1,
                    max: 40,
                    step: 1
                },

                light_range: {
                    label: "Light Range",
                    type: "range",
                    value: 15,
                    min: 1,
                    max: 40,
                    step: 1
                },

                temperature_range: {
                    label: "Temperature Strength",
                    type: "range",
                    value: 8,
                    min: 0,
                    max: 20,
                    step: 1
                },

                replace_palette: {
                    label: "Replace Existing Palette",
                    type: "checkbox",
                    value: false
                }
            },

            lines: [
                `
                <div style="padding: 8px 0 12px;">
                    <div style="
                        font-weight: 500;
                        margin-bottom: 10px;
                    ">
                        Gradient Preview
                    </div>

                    <div
                        id="gradient-preview-swatches"
                        style="
                            display: flex;
                            gap: 4px;
                            width: 100%;
                        ">
                    </div>

                    <div style="
                        display: flex;
                        justify-content: space-between;
                        margin-top: 8px;
                        font-size: 11px;
                        opacity: 0.7;
                    ">
                        <span>Cool Shadows</span>
                        <span>Original</span>
                        <span>Warm Light</span>
                    </div>
                </div>
                `
            ],

            buttons: ["Cancel", "Add to Palette"],
            cancelIndex: 0,
            confirmIndex: 1,

            onFormChange(formResult) {
                updateGradientPreview(formResult);
            },

            onOpen() {
                updateGradientPreview(
                    gradient_dialog.getFormResult()
                );
            },

            onConfirm(formResult) {
                lastSettings = formResult;

                // Make sure Blockbench's palette is available
                if (
                    typeof ColorPanel === "undefined" ||
                    !ColorPanel.palette
                ) {
                    Blockbench.showQuickMessage(
                        "Could not access the color palette."
                    );
                    return;
                }

                // Generate colors
                const colors = generateGradient(formResult);

                // REPLACE EXISTING PALETTE
                if (formResult.replace_palette) {

                    gradient_dialog.hide();

                    Blockbench.showMessageBox({
                        title: "Replace Existing Palette?",
                        message:
                            "This will remove all colors currently in your palette and replace them with " +
                            colors.length +
                            " generated colors. This cannot be undone by this plugin.",

                        icon: "warning",
                        buttons: ["Cancel", "Replace Palette"],
                        cancelIndex: 0,
                        confirmIndex: 1

                    }, (button) => {

                        // Only continue when Replace Palette is clicked
                        if (button !== 1) return;

                        ColorPanel.palette.purge();
                        ColorPanel.palette.push(...colors);

                        ColorPanel.saveLocalStorages();

                        Blockbench.showQuickMessage(
                            colors.length +
                            " colors replaced your palette!"
                        );

                        console.log("Replaced palette:", colors);
                    });

                    return;
                }

                // ADD TO EXISTING PALETTE
                const originalCount = ColorPanel.palette.length;

                colors.forEach(color => {
                    ColorPanel.palette.safePush(color.toLowerCase());
                });

                ColorPanel.saveLocalStorages();

                const addedCount =
                    ColorPanel.palette.length - originalCount;

                gradient_dialog.hide();

                Blockbench.showQuickMessage(
                    addedCount +
                    (addedCount === 1
                        ? " color added to palette!"
                        : " colors added to palette!")
                );

                console.log("Generated gradient:", colors);
            }
        });

        gradient_action = new Action(
            "color_gradient_generator_open",
            {
                name: "Color Gradient Generator",
                description: "Generate cool shadows and warm highlights from one color.",
                icon: "palette",

                click() {
                    let activeColor = "#3979C5";

                    // Read Blockbench's main selected color
                    if (
                        typeof ColorPanel !== "undefined" &&
                        typeof ColorPanel.get === "function"
                    ) {
                        activeColor = ColorPanel.get(false);
                    }

                    // Open dialog
                    gradient_dialog.show();

                    // Set starting color
                    gradient_dialog.setFormValues({
                        starting_color: activeColor
                    });
                }
            }
        );

        MenuBar.addAction(gradient_action, "tools");
    },

    onunload() {
        gradient_action?.delete();
        gradient_dialog?.delete();
    }
});
