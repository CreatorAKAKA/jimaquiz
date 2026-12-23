export function getMovement(type: 'boat' | 'fish' | 'yakatabune') {
  const roll = Math.random()

  const overtakenChance = type === 'yakatabune' ? 0.5 : type === 'boat' ? 0.7 : 0.4
  const overtakingChance = type === 'boat' ? 0.2 : 0.3

  // We overtake them
  if (roll < overtakenChance) {
    return {
      facing: 'right',
      direction: 'left',
    }
  }

  // They overtake us
  if (roll < overtakenChance + overtakingChance) {
    return {
      facing: 'right',
      direction: 'right',
    }
  }

  // Traveling against us
  return {
    facing: 'left',
    direction: 'left',
  }
}