import { Paper, Title } from '@mantine/core';

export default function DocsSection() {
  return (
    <Paper component="section" className="section-pane-container content-surface empty-content-surface" aria-labelledby="docs-heading">
      <Title order={1} id="docs-heading" className="section-heading">Пока пусто, ждите</Title>
    </Paper>
  );
}
