import { Paper, Title } from '@mantine/core';

export default function OrgHome() {
  return (
    <Paper component="section" className="section-pane-container content-surface empty-content-surface" aria-labelledby="home-heading">
      <Title order={1} id="home-heading" className="section-heading">Пока пусто, ждите</Title>
    </Paper>
  );
}
