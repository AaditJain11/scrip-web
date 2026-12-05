# Self-Hosted Fonts (W10)

Scrip Web loads zero external fonts or CDNs. The site renders cleanly with its
system fallback stack even before you add the `.ttf` files below, and logs no
console errors.

## Download and Rename Steps

Download these three open-licence (SIL Open Font License 1.1) font families from
Google Fonts and place the `.ttf` files in this `fonts/` directory with these
exact filenames:

1. **Archivo Black** → `fonts/ArchivoBlack-Regular.ttf`
2. **Archivo** → `fonts/Archivo-Regular.ttf` and `fonts/Archivo-Bold.ttf`
   *(If Google Fonts provides only a single variable `Archivo-VariableFont_wdth,wght.ttf` file, copy that same file under both `Archivo-Regular.ttf` and `Archivo-Bold.ttf`.)*
3. **Space Mono** → `fonts/SpaceMono-Regular.ttf` and `fonts/SpaceMono-Bold.ttf`

Also copy each family's `OFL.txt` licence file into `fonts/` (e.g.
`ArchivoBlack-OFL.txt`, `Archivo-OFL.txt`, `SpaceMono-OFL.txt`) before pushing.

## Licence Notes

- **Archivo Black** and **Archivo**: Copyright Omnibus-Type, licensed under the
  SIL Open Font License, Version 1.1.
- **Space Mono**: Copyright Colophon Foundry, licensed under the SIL Open Font
  License, Version 1.1.
