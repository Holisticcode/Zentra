#!/usr/bin/env python3
"""Builds ios/Zentra/Assets.xcassets (app icon, launch screen logo and colours) from the
website's own logo, public/zentra-mark.png, so the app always matches the site.

To use a designed icon instead, add ios/branding/AppIcon-1024.png (1024x1024, no transparency).
Needs Pillow:  python3 -m pip install pillow
"""
import json
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MARK = os.path.join(ROOT, "public", "zentra-mark.png")
CUSTOM_ICON = os.path.join(ROOT, "ios", "branding", "AppIcon-1024.png")
OUT = os.path.join(ROOT, "ios", "Zentra", "Assets.xcassets")
INFO = {"author": "xcode", "version": 1}


def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f, indent=2)


def fit(img, box):
    scale = min(box / img.width, box / img.height)
    return img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS)


def colour(r, g, b):
    return {"color-space": "srgb", "components": {"red": f"{r / 255:.3f}", "green": f"{g / 255:.3f}", "blue": f"{b / 255:.3f}", "alpha": "1.000"}}


def colour_set(name, light, dark=None):
    colours = [{"idiom": "universal", "color": colour(*light)}]
    if dark:
        colours.append({"idiom": "universal", "appearances": [{"appearance": "luminosity", "value": "dark"}], "color": colour(*dark)})
    write_json(os.path.join(OUT, f"{name}.colorset", "Contents.json"), {"colors": colours, "info": INFO})


def main():
    mark = Image.open(MARK).convert("RGBA")
    box = mark.getbbox()
    if box:
        mark = mark.crop(box)

    write_json(os.path.join(OUT, "Contents.json"), {"info": INFO})

    # App icon: one 1024x1024 image, no transparency (App Store rule).
    icon_dir = os.path.join(OUT, "AppIcon.appiconset")
    os.makedirs(icon_dir, exist_ok=True)
    if os.path.exists(CUSTOM_ICON):
        icon = Image.open(CUSTOM_ICON).convert("RGB").resize((1024, 1024), Image.LANCZOS)
    else:
        icon = Image.new("RGB", (1024, 1024), (255, 255, 255))
        m = fit(mark, 620)
        icon.paste(m, ((1024 - m.width) // 2, (1024 - m.height) // 2), m)
    icon.save(os.path.join(icon_dir, "AppIcon.png"))
    write_json(os.path.join(icon_dir, "Contents.json"), {
        "images": [{"filename": "AppIcon.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"}],
        "info": INFO,
    })

    # Launch screen logo at 1x/2x/3x (shown at 96pt).
    logo_dir = os.path.join(OUT, "LaunchLogo.imageset")
    os.makedirs(logo_dir, exist_ok=True)
    images = []
    for scale in (1, 2, 3):
        name = f"LaunchLogo@{scale}x.png"
        fit(mark, 96 * scale).save(os.path.join(logo_dir, name))
        images.append({"filename": name, "idiom": "universal", "scale": f"{scale}x"})
    write_json(os.path.join(logo_dir, "Contents.json"), {"images": images, "info": INFO})

    colour_set("LaunchBackground", (255, 255, 255), (11, 11, 18))
    colour_set("AccentColor", (0x5B, 0x47, 0xE0))
    print(f"Wrote {OUT}")


if __name__ == "__main__":
    main()
