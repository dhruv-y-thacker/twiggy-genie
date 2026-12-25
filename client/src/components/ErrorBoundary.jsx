import { Component } from 'react';

/** A drawing error shows a way out instead of a blank page. */
export class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="centre">
        <h1>Something went wrong on this page</h1>
        <p>Your cart and orders are safe.</p>
        <button className="button" onClick={() => window.location.reload()}>Reload</button>
      </main>
    );
  }
}
