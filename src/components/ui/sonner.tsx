import { Toaster as Sonner } from 'sonner';

interface ToasterProps {
  theme: 'light' | 'dark';
}

export function Toaster({ theme }: ToasterProps) {
  return (
    <Sonner
      theme={theme}
      position="bottom-left"
      toastOptions={{
        classNames: {
          toast:
            'group border border-border bg-card text-foreground shadow-lg rounded-none font-sans text-sm',
          description: 'text-muted-foreground text-xs',
          actionButton: 'bg-primary text-primary-foreground text-xs font-medium rounded-none px-2.5 py-1',
          cancelButton: 'bg-muted text-foreground text-xs font-medium rounded-none px-2.5 py-1',
        },
      }}
    />
  );
}
