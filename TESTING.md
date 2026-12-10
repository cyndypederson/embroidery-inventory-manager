# Testing StitchCraft

- `npm run test:ci` runs the commission, email matcher, sync unit and syntax checks offline. It works with or without a local `.env`.
- `npm run test:smoke:isolated` serves the public asset router on a temporary loopback port. Chrome uses an in-memory API fixture to check the phone URLs, project CRUD and desktop breakpoints.
- `npm run test:mobile-m` runs the phone portion of the same suite.
- `npm run test:sync:integration` verifies transactions against a disposable local MongoDB replica set. Set `SYNC_TEST_MONGO_PORT` to its loopback port. The script uses a generated database name and cleans it up. It ignores application connection credentials.

Run the fixture suite after changing shared client code. Run the MongoDB suite for changes to transaction or revision handling. The browser suite needs the Chrome build installed by Puppeteer.

Older test and report scripts can use the application database via `.env`. Check the configured target and script behavior before running them. Use isolated data for any mutable test.
