import ListView from '../../src/components/ListView.tsx';
import { listPublic } from '../../src/lib/api.ts';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const items = await listPublic();
  return (
    <main className="wide">
      <ListView items={items} />
    </main>
  );
}
