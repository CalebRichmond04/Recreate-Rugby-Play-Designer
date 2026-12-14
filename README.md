# Rugby Play Designer

**Rugby Play Designer** is a browser-based application for designing, visualizing, and animating rugby plays. It provides an interactive rugby pitch where users can position players, create movement paths, plan passing sequences, and visualize plays through playback controls.

**Live Website:** https://recreate-rugby-play-designer.pages.dev

---

## Features

- **Interactive Rugby Pitch:** Add, position, and organize players on a visual rugby field.
- **Player Movement:** Create player movement paths using straight lines, quadratic curves, and cubic Bezier curves.
- **Ball Movement:** Design passes, kicks, catches, and interceptions.
- **Multi-Phase Plays:** Create and organize plays across multiple phases.
- **Phase Carry-Over:** Carry player positions and play information between phases.
- **Animation and Playback:** Preview individual movements or play back complete sequences.
- **Drawing and Annotations:** Add visual markings and annotations to the pitch.
- **PNG Export:** Export the rugby pitch and designed plays as PNG images.
- **Project Import and Export:** Save and transfer projects using the `.rpd` file format.
- **Automatic Saving:** Projects are automatically saved in the browser using LocalStorage.

## Technologies Used

- React
- TypeScript
- Vite
- Tailwind CSS
- HTML5
- CSS
- SVG

## Getting Started

### Requirements

- Node.js
- npm
- A modern web browser

### Installation

1. Clone the repository or download the project files.
2. Open the project directory in a terminal.
3. Install the project dependencies:

```bash
npm ci
```

4. Start the development server:

```bash
npm run dev
```

5. Open the local URL displayed in the terminal to access the application.

### Production Build

To create a production build, run:

```bash
npm run build
```

The production-ready files will be generated in the `dist` directory.

To preview the production build locally:

```bash
npm run preview
```

## Project Storage

Rugby Play Designer uses browser LocalStorage to automatically save projects.

- Projects are saved locally in the user's browser.
- Saved projects can be restored when the application is reopened in the same browser.
- Projects can be exported as `.rpd` files for backup or transfer.
- Exported `.rpd` files can be imported into the application.

**Important:** Projects are not stored on a central server or synchronized between users. Clearing browser storage or using a different browser may result in saved projects being unavailable. Export important projects as `.rpd` files to keep backups.

## Deployment

The application is hosted using **Cloudflare Pages** and connected to its GitHub repository.

- Hosting: Cloudflare Pages
- Source Code: GitHub
- Deployment: Automatic deployment when changes are pushed to the production branch.

**Live Application:** https://recreate-rugby-play-designer.pages.dev

## Purpose

Rugby Play Designer was developed as a desktop-focused application to make it easier to plan, organize, and visualize rugby plays. It provides coaches, players, and rugby enthusiasts with an interactive tool for creating and reviewing rugby strategies.****
