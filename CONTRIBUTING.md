# Contributing

Bug reports and ideas are welcome in [GitHub issues](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/issues). Test reports from real Pega systems help the most.

**Please don't attach** real identity documents, customer data, server addresses or passwords.

## Changing the code

1. Start from `release/25.1`. The other branches use the same component with three different import lines, so a fix is made there first and then copied.
2. Before you open a pull request, run:

   ```shell
   npm run lint
   npm run test
   npm run buildComponent -- Alamaticz_Custom_CameraCapture N N
   ```

3. Add new visible text to `localizations.json`. A test checks this.

By contributing, you agree that your work is licensed under the Apache License 2.0.
