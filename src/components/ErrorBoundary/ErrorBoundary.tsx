import { Button } from "@/components/Button";

export class ErrorBoundary extends React.Component<
  React.PropsWithChildren,
  { failed: boolean }
> {
  public state = { failed: false };

  public static getDerivedStateFromError() {
    return { failed: true };
  }

  public componentDidCatch(error: Error) {
    logger.error("Extension UI crashed", error);
  }

  public render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" style={{ padding: "16px" }}>
        <p>This extension screen could not be displayed.</p>
        <Button onClick={() => window.location.reload()}>Retry</Button>
      </div>
    );
  }
}
