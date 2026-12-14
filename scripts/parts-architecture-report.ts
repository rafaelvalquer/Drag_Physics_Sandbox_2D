import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CAREER_CARS } from '../src/data/cars/campaign';
import type { CarConfig } from '../src/data/schema';
import { familyOf, incompatibility, transmissionKindOf } from '../src/game/career/tuning/BuildResolverV2';
import { CATEGORY_LABEL, findPart, type PartCategory } from '../src/game/career/tuning/parts';
import { physicalSlotOf, progressionOf } from '../src/game/career/tuning/partProgression';
import { compatibleOnlineParts, PREPARATION_TREES } from '../src/game/online/preparation';

const output = process.argv[2] ?? 'docs/workshop';
const errors: string[] = [];
const drivetrainSlots = new Set<PartCategory>([
  'engine-flywheel', 'clutch', 'transmission-gearbox', 'gearbox', 'differential', 'awd', 'electronics-launch',
]);

function inspect(car: CarConfig) {
  const tree = PREPARATION_TREES.get(car.id);
  if (!tree) throw new Error(`Árvore ausente para ${car.id}`);
  const compatible = compatibleOnlineParts(car);
  const remaining = new Map(tree.nodes.map((node) => [node.id, node]));
  if (!remaining.has('original')) errors.push(`${car.id} não possui o nó inicial`);
  if (remaining.size !== tree.nodes.length) errors.push(`${car.id} possui IDs de nós repetidos`);
  const reached = new Set<string>();
  const unlocked = new Set<string>();
  while (remaining.size > 0) {
    const reachable = [...remaining.values()].filter((node) => node.prerequisites.every((id) => reached.has(id)));
    if (reachable.length === 0) {
      errors.push(`${car.id} possui nós inalcançáveis: ${[...remaining.keys()].join(', ')}`);
      break;
    }
    for (const node of reachable) {
      const original = node.id === 'original';
      if ((original && (node.costPP !== 0 || node.prerequisites.length !== 0)) ||
          (!original && (node.costPP <= 0 || node.prerequisites.length === 0))) {
        errors.push(`${car.id}/${node.id} possui custo ou pré-requisito inválido`);
      }
      if (!Number.isInteger(node.costPP)) errors.push(`${car.id}/${node.id} possui custo não inteiro`);
      for (const id of node.unlocksPartIds) {
        const part = findPart(id);
        if (!part || incompatibility(car, part) || unlocked.has(id)) errors.push(`${car.id}/${node.id} possui peça inválida ou repetida: ${id}`);
        unlocked.add(id);
      }
      reached.add(node.id);
      remaining.delete(node.id);
    }
  }
  for (const part of compatible) {
    if (!unlocked.delete(part.id)) errors.push(`${car.id} não desbloqueia ${part.id}`);
  }
  for (const id of unlocked) errors.push(`${car.id} desbloqueia peça fora do catálogo: ${id}`);

  const family = familyOf(car);
  const drivetrain = compatible.filter((part) => drivetrainSlots.has(physicalSlotOf(part))).map((part) => {
    const progression = progressionOf(part, family, car.id);
    return {
      id: part.id, name: part.name, slot: physicalSlotOf(part),
      series: progression?.group ?? null, stage: progression?.tier ?? null,
    };
  });
  return {
    id: car.id, name: car.name, family: car.engine.family ?? car.engine.id, engineArchitecture: car.engine.architecture,
    induction: car.engine.induction, drive: car.drivenAxle, transmission: transmissionKindOf(car),
    treeVersion: tree.version, nodes: tree.nodes, drivetrain,
  };
}

const rows = CAREER_CARS.map(inspect);
const treeLines = [
  '# Árvores de preparação Online', '',
  'Cada projeto mantém os próprios PP. Os custos abaixo somam a árvore completa de um veículo.',
  'O [inventário por nó](parts-architecture.json) registra pré-requisitos, custos e IDs de peças.',
  '', '| Veículo | Família | Versão | Ramos | Nós | Peças | Total de PP |', '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
];
const drivetrainLines = [
  '# Compatibilidade de transmissão e diferenciais', '',
  'As opções são agrupadas pelo slot físico. Cada número corresponde a um estágio de preparação.',
  'A preparação dos automáticos altera o controle de troca e preserva o hardware de transmissão no resolver.',
  'A tração integral usa acoplamento central e distribuição de torque. O modelo 2D não possui diferenciais laterais independentes por eixo.',
  'As opções individuais por veículo estão disponíveis no [inventário de compatibilidade](parts-architecture.json).',
  '', '| Veículo | Família | Motor | Aspiração | Transmissão | Tração | Slots e estágios |', '| --- | --- | --- | --- | --- | --- | --- |',
];
for (const row of rows) {
  const branches = new Set(row.nodes.filter((node) => node.id !== 'original').map((node) => node.branchId));
  const numParts = row.nodes.reduce((n, node) => n + node.unlocksPartIds.length, 0);
  const total = row.nodes.reduce((n, node) => n + node.costPP, 0);
  treeLines.push(`| ${row.name} | ${row.family} | ${row.treeVersion} | ${branches.size} | ${row.nodes.length} | ${numParts} | ${total} |`);
  const slots = [...drivetrainSlots].flatMap((slot) => {
    const parts = row.drivetrain.filter((part) => part.slot === slot);
    if (!parts.length) return [];
    const stages = [...new Set(parts.flatMap((part) => part.stage ?? []))].sort((a, b) => a - b);
    const label = slot === 'gearbox' ? 'Câmbio automático / dupla embreagem' : CATEGORY_LABEL[slot];
    return [stages.length ? `${label} (${stages.join('/')})` : label];
  });
  drivetrainLines.push(`| ${row.name} | ${row.family} | ${row.engineArchitecture} | ${row.induction} | ${row.transmission} | ${row.drive} | ${slots.join(' · ')} |`);
}

mkdirSync(output, { recursive: true });
writeFileSync(join(output, 'parts-preparation-trees.md'), treeLines.concat('').join('\n'));
writeFileSync(join(output, 'parts-transmission-compatibility.md'), drivetrainLines.concat('').join('\n'));
writeFileSync(join(output, 'parts-architecture.json'), JSON.stringify({ cars: rows, errors }, null, 2) + '\n');
console.log(`${rows.length} veículos, ${rows.reduce((n, row) => n + row.nodes.length, 0)} nós, ${errors.length} falhas de preparação.`);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
}
