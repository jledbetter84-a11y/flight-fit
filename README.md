# Pine & Chain

A free disc golf scorecard for your phone. No ads, no account, no limit on round history.

- **Play:** score a round hole by hole. Players stay in the order you set. Pars are saved per course and layout.
- **Rounds:** every finished round, with simple stats per player and a course filter.
- **UDisc import:** in the UDisc app tap You, the menu, Rounds, the menu again, then Export to CSV. Import that file under Rounds.
- **Export and backup:** a CSV in the same shape as UDisc's export, plus a JSON backup you can restore on another phone.
- **Bag:** the Flight Fit tool. Set your distance and see how each disc flies for your arm.

Data is stored in the browser on each device (localStorage). Nothing is sent anywhere.

## Run it

Plain static files with no build step. Serve the folder with any static host. It installs to the home screen and works offline once loaded over https.

```
python3 -m http.server 8000
```

## Notes

- Disc flight numbers are the makers' published ratings. Check them against the makers' sites before a public launch.
- Fonts (Barlow, Barlow Condensed, IBM Plex Mono) are self-hosted under the SIL Open Font License.
- Next up: courses from OpenStreetMap, GPS distance to the basket, throw measuring.
