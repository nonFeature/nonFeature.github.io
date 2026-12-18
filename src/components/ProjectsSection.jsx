import { Paper, Title } from '@mantine/core';

export default function ProjectsSection() {
  return (
    <Paper component="section" className="section-pane-container content-surface empty-content-surface" aria-labelledby="projects-heading">
      <Title order={1} id="projects-heading" className="section-heading">Пока пусто, ждите</Title>
    </Paper>
  );
}
