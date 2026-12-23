# Taximan

**Front seat in the taxi? Taximan counts the change for you.**

Everyone knows the front-seat problem: money comes from every row, someone says "two Mabopane, one Wonderpark" and hands over R100, and you have to work out the change while the taxi moves. Taximan does the maths.

**Use it:** https://ngobeni.dev/taximan/. It works in any phone browser. Add it to your home screen and it opens instantly, even with no signal.

## What it does

- **Collect.** Tap where each person is going (tap twice for two people), then tap the note they gave. Taximan shows the change in big numbers and how to make it up, like `R50 + R10 + R1`.
- **Group payments.** One person paying for several people, to different places, on one note.
- **Owe them later.** No change on you yet? Save it with a note ("back row, grey hoodie") so nobody gets forgotten.
- **Trip total.** Passengers, fares, cash in hand and exactly what to hand the driver, keeping back what you still owe.
- **Quick chart.** Change for R10, R20, R50, R100 and R200 for any destination and number of people, ready before the money comes.
- **Your routes.** Add your own destinations and fares. When fares go up, move every fare by R1, R2 or R5 at once.
- **Share link.** Send your routes and fares to someone on the same route. Opening the link loads them, and it doubles as a backup.
- **Undo** for when the taxi hits a bump.

## Privacy

There are no accounts and no server. Your routes and trips are saved only in your phone's browser (`localStorage`) and never leave it. Clearing your browser data removes them. On iPhone, add Taximan to your home screen so Safari keeps the data.

## Run it yourself

It's plain HTML, CSS and JavaScript, with no build step and no dependencies.

```sh
git clone https://github.com/ngobeniew/taximan.git
cd taximan
python -m http.server 8000
```

Then open http://localhost:8000. Offline mode needs `http://localhost` or HTTPS, because service workers don't run from `file://`.

| File | What it is |
| --- | --- |
| `index.html` | The page and its icons |
| `app.js` | Everything: change maths, screens, saving, share links |
| `app.css` | Styles, with light and dark themes |
| `sw.js` | Offline cache. Bump `VERSION` when you change a file |
| `manifest.webmanifest` | Lets phones install it to the home screen |

## Contributing

Ideas and fixes are welcome. Open an issue or a pull request. Please keep it fast, offline-first and easy to use with one hand in a moving taxi.

## License

[MIT](LICENSE) © Edwin Ngobeni · [ngobeni.dev](https://ngobeni.dev)
