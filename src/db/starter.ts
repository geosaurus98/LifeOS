/**
 * Launcher entries created on first run. These are configuration, not
 * demonstration data: they point at the user's own repositories and are fully
 * editable. Launch URLs are only filled in where the deployment is known.
 */
export interface StarterApp {
  name: string;
  description: string;
  url: string;
  icon: string;
  category: string;
  favourite: boolean;
  repo: string | null;
  integration: string;
}

export const STARTER_APPS: StarterApp[] = [
  { name: "FormLab", description: "Nutrition, recipes, meal planning, groceries, pantry and gym training", url: "https://geosaurus98.github.io/FormLab/", icon: "🏋️", category: "Health & fitness", favourite: true, repo: "geosaurus98/FormLab", integration: "Link only. Data: Settings → Export full backup (JSON)." },
  { name: "DecisionLab", description: "Personal finances, budgeting, weighted decisions and projections", url: "", icon: "⚖️", category: "Finance", favourite: true, repo: "geosaurus98/DecisionLab", integration: "Link only. Decisions here deep-link to DecisionLab; no financial data is imported." },
  { name: "Trip Budget Explorer", description: "Route comparison, trip budgets and shared travel expenses", url: "", icon: "🧭", category: "Travel", favourite: true, repo: "geosaurus98/Trip-Budget-Explorer", integration: "Link only (runs locally with Streamlit)." },
  { name: "Cull", description: "Belongings, usage tracking and cost-per-use", url: "", icon: "📦", category: "Life admin", favourite: false, repo: "geosaurus98/Cull", integration: "Link only. Data: Stats → Settings → Export backup (JSON)." },
  { name: "Recipe Book", description: "Structured recipe collection", url: "", icon: "📖", category: "Health & fitness", favourite: false, repo: "geosaurus98/recipe-book", integration: "Link only." },
  { name: "Farm Weather Station", description: "Agricultural weather monitoring", url: "", icon: "🌦️", category: "Engineering", favourite: false, repo: "geosaurus98/farm-weather-station", integration: "Link only." },
  { name: "Portfolio", description: "Personal engineering portfolio", url: "", icon: "🧑‍💻", category: "Career", favourite: false, repo: "geosaurus98/portfolio", integration: "Link only." },
  { name: "NBA Stats", description: "Basketball statistics and analytics", url: "", icon: "🏀", category: "Fun", favourite: false, repo: "geosaurus98/NbaStats", integration: "Link only." },
  { name: "Games App", description: "Playable games", url: "", icon: "🎮", category: "Fun", favourite: false, repo: "geosaurus98/GamesApp", integration: "Link only." },
  { name: "Daily Games", description: "Daily puzzle tracking", url: "", icon: "🧩", category: "Fun", favourite: false, repo: "geosaurus98/DailyGames", integration: "Link only." },
  { name: "Card Game App", description: "Card and dice game rules and scorekeeping", url: "", icon: "🃏", category: "Fun", favourite: false, repo: "geosaurus98/Card-Game-App", integration: "Link only." },
  { name: "Notion", description: "Knowledge base and documents", url: "https://www.notion.so/", icon: "📝", category: "Productivity", favourite: true, repo: null, integration: "Optional read-only integration (Connections)." },
  { name: "Google Calendar", description: "Calendar", url: "https://calendar.google.com/", icon: "📅", category: "Productivity", favourite: true, repo: null, integration: "Optional read-only integration (Connections)." },
  { name: "Gmail", description: "Email", url: "https://mail.google.com/", icon: "✉️", category: "Productivity", favourite: false, repo: null, integration: "Optional metadata-only integration (Connections)." },
  { name: "GitHub", description: "Repositories", url: "https://github.com/geosaurus98", icon: "🐙", category: "Engineering", favourite: true, repo: null, integration: "Optional read-only integration (Connections)." },
  { name: "ChatGPT", description: "Assistant", url: "https://chatgpt.com/", icon: "💬", category: "Productivity", favourite: false, repo: null, integration: "Link only." },
];
