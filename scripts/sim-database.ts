export const SIM_REPOSITORY = 'wowsims/forever';

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);
  return (await response.json()) as T;
}

const latestCommit = read<{ sha: string }>(
  `https://api.github.com/repos/${SIM_REPOSITORY}/commits/HEAD`,
);

export async function readSimDatabase<T>(name: 'db' | 'leftover_db' | 'tooltips'): Promise<T> {
  const { sha } = await latestCommit;
  return read<T>(
    `https://raw.githubusercontent.com/${SIM_REPOSITORY}/${sha}/assets/database/${name}.json`,
  );
}

export const simCommit = async () => (await latestCommit).sha;
