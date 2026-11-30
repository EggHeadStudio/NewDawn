import { expect, type Page } from '@playwright/test';

type Piece = { id: string; x: number; y: number; z: number; kind: string };

export async function removePiece(page: Page, piece: Piece) {
  if (await page.locator('#placementToolbar').isVisible()) await page.keyboard.press('Escape');
  await page.locator('#toolHubButton').click();
  await page.locator('#toolHubRemove').click();
  await expect(page.locator('#removeToolbar')).toBeVisible();
  const findPoint = () => page.evaluate(piece => {
    const debug = window as Window & {
      __newDawnState(): { removal: { target: string | null } };
      __newDawnProject(point: { x: number; y: number; z: number }): { x: number; y: number };
    };
    const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
    const height = piece.kind === 'roof' ? 2.8 : piece.kind === 'wall' ? 1 : 0.1;
    const center = debug.__newDawnProject({ x: piece.x, y: piece.y + height, z: piece.z });
    for (let radius = 0; radius <= 240; radius += 8) {
      for (let dy = -radius; dy <= radius; dy += 8) for (let dx = -radius; dx <= radius; dx += 8) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const x = center.x + dx, y = center.y + dy;
        if (x < 2 || x >= innerWidth - 2 || y < 2 || y >= innerHeight - 2
          || document.elementFromPoint(x, y) !== canvas) continue;
        canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
        if (debug.__newDawnState().removal.target === `piece:${piece.id}`) return { x, y };
      }
    }
    return null;
  }, piece);
  for (let attempt = 0; attempt < 8; attempt++) {
    await page.waitForTimeout(600);
    const point = await findPoint();
    if (point) {
      await page.mouse.move(point.x, point.y);
      await page.mouse.click(point.x, point.y);
      try {
        await expect(page.locator('#removeStatus')).toHaveText('Removed; materials returned', { timeout: 1200 });
        await page.locator('#removeExit').click();
        return;
      } catch {
        // The camera can continue easing after the point was sampled.
      }
    }
    await page.mouse.move(400, 300);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(540, 300, { steps: 4 });
    await page.mouse.up({ button: 'right' });
  }
  throw new Error(`Could not remove ${piece.kind} ${piece.id}`);
}
