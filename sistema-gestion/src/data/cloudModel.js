export function upsertCloudAlternative(cloud, alternative) {
  const alternatives = cloud.alternatives ?? []
  const exists = alternatives.some((item) => item.id === alternative.id)
  return {
    ...cloud,
    alternatives: exists
      ? alternatives.map((item) => item.id === alternative.id ? alternative : item)
      : [...alternatives, alternative],
  }
}
