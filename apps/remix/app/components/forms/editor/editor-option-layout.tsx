import type { OptionMeta } from '@documenso/lib/universal/field-renderer/option-layout';
import { Input } from '@documenso/ui/primitives/input';
import { Label } from '@documenso/ui/primitives/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@documenso/ui/primitives/select';
import { Trans, useLingui } from '@lingui/react/macro';
import { useId, useState } from 'react';

export const EditorOptionLayout = ({
  value,
  onChange,
}: {
  value: OptionMeta;
  onChange: (changes: Pick<OptionMeta, 'direction' | 'optionLayout'>) => void;
}) => {
  const { t } = useLingui();
  const id = useId();
  const layout = value.optionLayout;
  const direction = layout?.freeform ? 'freeform' : value.direction;
  const spacing = layout?.spacing;
  const [spacingDraft, setSpacingDraft] = useState<string | null>(null);
  const changeDirection = (next: string) => {
    if (next === 'freeform') {
      onChange({
        direction: value.direction,
        optionLayout: { freeform: true, spacing: spacing ?? (value.fontSize ?? 12) + 10, boxes: layout?.boxes ?? [] },
      });
    } else if (next === 'horizontal' || next === 'vertical') {
      onChange({ direction: next, optionLayout: layout && { ...layout, freeform: false } });
    }
  };
  return (
    <>
      <div className="grid grid-cols-2 items-end gap-2">
        <div className={layout?.freeform ? 'col-span-2 space-y-2' : 'space-y-2'}>
          <Label htmlFor={id}>
            <Trans>Layout</Trans>
          </Label>
          <Select value={direction} onValueChange={changeDirection}>
            <SelectTrigger
              id={id}
              data-testid="field-form-direction"
              className="w-full bg-background px-2 text-muted-foreground"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="vertical">
                <Trans>Vertical</Trans>
              </SelectItem>
              <SelectItem value="horizontal">
                <Trans>Horizontal</Trans>
              </SelectItem>
              <SelectItem value="freeform">
                <Trans>Freeform</Trans>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        {!layout?.freeform && (
          <div className="space-y-2">
            <Label htmlFor={`${id}-spacing`}>
              <Trans>Spacing (pt)</Trans>
            </Label>
            <Input
              id={`${id}-spacing`}
              type="number"
              min={1}
              step="any"
              placeholder={t`Auto`}
              value={spacingDraft ?? (spacing === undefined ? '' : Number(spacing.toFixed(2)))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              onChange={(event) => {
                const input = event.currentTarget;
                setSpacingDraft(input.value);
                if (!input.validity.valid || !input.value) {
                  return;
                }
                const next = input.valueAsNumber;
                if (next !== spacing) {
                  onChange({ direction: value.direction, optionLayout: { spacing: next, freeform: false, boxes: [] } });
                }
              }}
              onBlur={() => setSpacingDraft(null)}
            />
          </div>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        {layout?.freeform ? (
          <Trans>Drag each option on the page. Arrow keys move the whole field.</Trans>
        ) : (
          <Trans>Spacing is measured from center to center.</Trans>
        )}
      </p>
    </>
  );
};
