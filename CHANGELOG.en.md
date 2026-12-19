# Changelog

[Português](CHANGELOG.md) · English

All notable changes to Unistaller are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## [0.2.0] — unreleased

### Added
- **Three themes: Graphite, Light and Ocean.** Switch them in Settings, at the bottom of the menu. The change applies at once and is saved.
- **English interface.** Portuguese (default) or English in Settings, with dates and numbers in each language's format. Messages that come from Windows stay in Portuguese.
- **Restore point before uninstalling**, like Revo. The option is on by default. If Windows already has a point from the last 24 hours (it only makes one a day), the app shows its date and carries on. If System Restore is turned off, it asks whether to continue without one. Batch uninstalls create a single point before the first program.
- **Leftover review in two groups, "Registry" and "Folders and files"**, each with a count, a size and select/clear all, so you see exactly what will be removed before confirming.
- **Filters on the program list**: type (Win32 / Store), size, install date and publisher, with ascending or descending sort on any column.
- **Filters that depend on each other**: every option shows how many programs remain with the other filters applied, and options with none are disabled. With "Last 7 days", a publisher installed years ago drops out of the list.
- Batch uninstall warns when checked programs are hidden by the filters.

### Fixed
- The program list did not scroll to the end on some screens.
- "Last 7 days" left out an install made exactly 7 days earlier, depending on the time of day.

### Security
- The backend only removes items it found itself in the last leftover scan. The interface cannot ask it to remove an arbitrary path.
- Quarantine re-checks the list of protected system locations before moving anything.
- Content Security Policy enabled in the app window.
- The program name passed to PowerShell when creating a restore point is filtered to letters, digits and `.-_()+`.

## [0.1.0] — 2026-12-18

First public release.

- Lists Win32 programs (64- and 32-bit, machine and user) and Microsoft Store apps, with icon, publisher, date and size.
- Guided 4-step uninstall with silent mode (MSI, Inno, NSIS), forced removal and batch uninstall.
- Leftover scan with a confidence score and a reason for every item, a veto list of system folders, and a quarantine you can undo from History.
- Cleanup (18 rules), disk optimization (TRIM on SSD, defrag on HDD) and a startup manager.

[0.2.0]: https://github.com/gabrielsotnas/unistaller/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/gabrielsotnas/unistaller/releases/tag/v0.1.0
