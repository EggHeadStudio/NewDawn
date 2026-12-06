import type { GameSystem } from '../../game/system';

export const minimapSystem: GameSystem = {
  id: 'minimap',
  init() {},
  update(context) {
    const { player, world } = context;
    const { vehicle, driving, buildings, enemies, wildlife } = context.entities;
    const map = context.ui.root.querySelector<HTMLCanvasElement>('#minimap')!;
    const ctx = map.getContext('2d')!;
    const scale = 1.7;
    ctx.clearRect(0, 0, map.width, map.height);
    ctx.fillStyle = '#78a96a';
    ctx.fillRect(0, 0, map.width, map.height);
    for (let y = -45; y < 45; y += 4) {
      for (let x = -45; x < 45; x += 4) {
        const wx = player.position.x + x;
        const wz = player.position.z - y;
        const h = world.heightAt(wx, wz);
        const alpine = world.earthTerrain ? ['rock', 'snow'].includes(world.atlasBiome(wx, wz, h)) : h > 4.4;
        ctx.fillStyle = h < 0 ? '#4e9daa' : alpine ? '#7d8580' : '#72a85d';
        ctx.fillRect(map.width / 2 + x * scale - 3, map.height / 2 + y * scale - 3, 7, 7);
      }
    }
    ctx.fillStyle = '#f4ce68';
    ctx.beginPath();
    ctx.arc(map.width / 2, map.height / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f3f5e8';
    ctx.save();
    ctx.translate(map.width / 2, map.height / 2);
    const heading = driving ? vehicle.rotation.y + Math.PI / 2 : player.rotation.y;
    ctx.rotate(heading);
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(-5, -4);
    ctx.lineTo(5, -4);
    ctx.closePath();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#263d35';
    ctx.stroke();
    ctx.fill();
    ctx.restore();
    buildings.forEach(building => {
      ctx.fillStyle = '#bf6c45';
      ctx.fillRect(map.width / 2 + (building.position.x - player.position.x) * scale, map.height / 2 - (building.position.z - player.position.z) * scale, 5, 5);
    });
    enemies.forEach(enemy => {
      ctx.fillStyle = '#b84d55';
      ctx.fillRect(map.width / 2 + (enemy.position.x - player.position.x) * scale, map.height / 2 - (enemy.position.z - player.position.z) * scale, 4, 4);
    });
    wildlife.forEach(animal => {
      if (animal.health <= 0) return;
      ctx.fillStyle = animal.species === 'wolf' ? '#9a5962' : '#f2e4a5';
      ctx.fillRect(map.width / 2 + (animal.x - player.position.x) * scale, map.height / 2 - (animal.z - player.position.z) * scale, 3, 3);
    });
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#263d35';
    ctx.strokeText('N', map.width / 2, 20);
    ctx.fillStyle = '#f3f5e8';
    ctx.fillText('N', map.width / 2, 20);
    ctx.strokeStyle = '#dfeada';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(map.width / 2, map.height / 2, 82, 0, Math.PI * 2);
    ctx.stroke();
  },
};
