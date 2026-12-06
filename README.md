# Flight Fit

Flight numbers printed on disc golf discs assume a fast, pro-level arm. Flight Fit takes how far you throw and shows how each disc will actually fly for you:

- A bird's-eye view of each disc's predicted flight at your arm speed
- Printed flight numbers next to "for your arm" numbers
- A recommended seven-disc starting bag
- A gap finder: missing distances, missing turnover or overstable discs, duplicates, discs too fast for your arm
- A searchable library of 66 popular discs

It's a single static page (`index.html`) with no build step, no server and no user data. Your bag is saved in your own browser.

## Run locally

Open `index.html` in a browser.

## Deploy (free)

Cloudflare Pages: connect this repository, leave the build command empty, set the output directory to `/`.

## Notes

- Flights and distances are estimates from a simple arm-speed model. Use them for comparing discs, not exact predictions.
- Flight numbers are manufacturers' published ratings. Verify them against manufacturer sites before a public launch.
