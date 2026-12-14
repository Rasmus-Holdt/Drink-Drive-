# Brand mark

A pint with a golf ball teed up on the foam and a driver crossed behind the glass, sticker style:
lime (#C6FF3D) outline, ink (#07080A) lines, hard green drop shadow.

The mark is generated, not hand-edited. To change it, edit `build_logo.py`, then:

```bash
python3 assets/brand/build_logo.py
swift assets/brand/render.swift assets/brand/icon.svg assets/images/icon.png 1024
swift assets/brand/render.swift assets/brand/icon.svg assets/images/favicon.png 48
swift assets/brand/render.swift assets/brand/mark.svg assets/images/splash-icon.png 512
swift assets/brand/render.swift assets/brand/mark.svg assets/images/logo-mark.png 512
swift assets/brand/render.swift assets/brand/android-foreground.svg assets/images/android-icon-foreground.png 512
swift assets/brand/render.swift assets/brand/android-background.svg assets/images/android-icon-background.png 512
swift assets/brand/render.swift assets/brand/android-monochrome.svg assets/images/android-icon-monochrome.png 432
```

`render.swift` uses AppKit, so it runs on any Mac without extra tools.
