# MetaLab 0.2 — M-D / M-9

Unofficial Pokémon Champions team workspace. Open `site/index.html` for the offline watchlist preview. It contains 27 user-listed groups, 29 selectable species/forms, without fabricated usage or ranks. Alternative forms share their group's list position. Whimsicott is Grass/Fairy.

## Publish an automatically refreshed board (GitHub Pages)

1. Create a GitHub account and a new **public** repository named `metalab`, initialize with a README, default branch `main`. Install GitHub Desktop if you do not already have Git installed.
2. In GitHub Desktop clone the repository. Extract this ZIP and copy the **contents** of `metalab-project` into the cloned folder. Include the hidden `.github` folder (Windows Explorer: View > Show > Hidden items). Do not nest the project folder inside the repo.
3. Commit all files and push to `main`. In the repository's Settings > Pages, choose **GitHub Actions** as the source. Go to Actions > Update and publish MetaLab > Run workflow. If prompted, enable Actions first. A successful deployment displays your website URL under the `github-pages` deployment and Settings > Pages.
4. Open that URL. Before December 7 the workflow publishes the seed board; from December 7, 2026 00:00 CET, the scheduled job checks every six hours (00/06/12/18 CET). The hosted page checks the shared snapshot every minute while open, without asking visitors to update it manually. GitHub scheduled runs may be delayed or disabled after inactivity. The job deliberately stops at the end of the verified M-9 season on Jan 6, 2027; update season validation after official M-10 confirmation.
5. Source cards show errors and last available timestamps. If sources fail, the board keeps its last matching snapshot if available; otherwise it shows the offline seed or empty data. GitHub Actions cache is best-effort, not a permanent archive. The initial workflow can be run before Dec 7 to publish the seed, not to bypass the start date.

## Local testing (optional)

With Python 3.10+ installed, open a terminal in this folder and run `python update.py --force` to try the APIs before the schedule, then `python -m http.server 8000 --directory site`. Visit `http://localhost:8000`. A standalone HTML file is not a background collector. Local refreshes are manual unless you configure Windows Task Scheduler, or use the hosted workflow above. No API keys required for documented endpoints. Live endpoint responses have not been verified from the development environment.

## Data sources and scope

- Pokémon Champions Battle Data: https://championsbattledata.com/api_guide — top 30 in-game ranks, both formats, on-demand individual scouting. Attribution shown in UI. Cache only the small display snapshot; never a bulk mirror. API terms: https://championsbattledata.com/api-rules/.
- MetaRoll: https://metaroll.app/api/v1/docs — alternate capture of the same Doubles ladder, with source timestamp and prior rank when available. Not merged as independent observations.
- Smogon: https://www.smogon.com/stats/ — M-D-only monthly simulator reports, all-rating weighted usage. Discover matching filenames; until M-D appears, unavailable. No M-C substitution.
- Limitless Play: https://docs.limitlesstcg.com/developer/tournaments — provisional tournament adapter. Up to 12 recent eligible events of at least 16 players, max 20 listings per matching format, recognized six-Pokémon submitted teams only. Species as submitted, no Mega inference; not official major-event coverage or exhaustive tournament usage. Unknown decklist schema fails safely. Some custom rules may evade name checks. The UI shows the sampled denominator. Public display only; check terms before broader publication.
- Official rule dates: https://news.pokemon-home.com/en/page/878.html and https://champions-news.pokemon-home.com/en/page/884.html. M-D ends March 3, 2027; M-9 ends January 6. Season rollover is intentionally guarded pending official confirmation.
- Other sites (Pikalytics, TrainerOps, Pokémon Zone, PokéChamp DB, Doubles Dex, DexDB, Champions Dex) are useful references but not wired without verified access/permission; many reuse the same underlying sources. No scraping of undocumented endpoints.

The team editor remains prototype-only; no legality, damage, or recommendation engine yet. Type badges in this release cover the supplied watchlist; other Pokémon may have no type shown. Local storage is per browser/origin; export team JSON from the old version to migrate reliably. Source adapter tests use mock data, not live API calls.
