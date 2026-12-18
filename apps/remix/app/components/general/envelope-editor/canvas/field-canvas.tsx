import type { TLocalField } from '@documenso/lib/client-only/hooks/use-editor-fields';
import { useCurrentEnvelopeEditor } from '@documenso/lib/client-only/providers/envelope-editor-provider';
import { EDITOR_DUPLICATE_ITEM_OFFSET } from '@documenso/lib/constants/envelope-editor';
import { canFieldTypeBeGrouped } from '@documenso/lib/constants/field-groups';
import { generateFieldGroupId } from '@documenso/lib/utils/field-groups';
import { canRecipientFieldsBeModified } from '@documenso/lib/utils/recipients';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@documenso/ui/primitives/context-menu';
import { Dialog, DialogContent, DialogTitle } from '@documenso/ui/primitives/dialog';
import { Trans, useLingui } from '@lingui/react/macro';
import { formatForDisplay, useHotkeys, useKeyHold } from '@tanstack/react-hotkeys';
import Konva from 'konva';
import {
  AlignStartVerticalIcon,
  ClipboardPasteIcon,
  CopyIcon,
  CopyPlusIcon,
  GroupIcon,
  KeyboardIcon,
  ScissorsIcon,
  SquareStackIcon,
  TrashIcon,
  UngroupIcon,
  UserCircleIcon,
} from 'lucide-react';
import { type MouseEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { EnvelopeCanvasActionBar } from './envelope-canvas-action-bar';
import { EnvelopeCanvasFieldActionButtons } from './envelope-canvas-field-action-buttons';
import type { EnvelopeCanvas } from './envelope-canvas-types';
import { useCanvasSession } from './field-canvas-provider';
import { type Alignment, type Axis, boundOffset, layoutFields, type Offset, translateFields } from './field-layout';
import type { useEnvelopeCanvasFieldsLayer } from './use-envelope-canvas-fields-layer';
import type { EnvelopeCanvasSelectionApi } from './use-envelope-canvas-selection';
import { getFieldAt, useFieldDrag } from './use-field-drag';

type Props = {
  canvas: EnvelopeCanvas;
  container: RefObject<HTMLDivElement | null>;
  selection: EnvelopeCanvasSelectionApi;
  fields: ReturnType<typeof useEnvelopeCanvasFieldsLayer>;
  enabled: boolean;
  itemId: string;
};

const defaultOffset = { x: EDITOR_DUPLICATE_ITEM_OFFSET, y: EDITOR_DUPLICATE_ITEM_OFFSET };

export const FieldCanvas = ({ canvas, container, selection, fields, enabled, itemId }: Props) => {
  const { t } = useLingui();
  const session = useCanvasSession();
  const { envelope, editorFields } = useCurrentEnvelopeEditor();
  const [help, setHelp] = useState(false);
  const pastePoint = useRef<Offset | undefined>(undefined);
  const repeat = useRef<{ ids: string[]; offset: Offset } | null>(null);
  const space = useKeyHold('Space');
  const selected = fields.getSelectedFields();
  const first = selected[0];
  const recipients = envelope.recipients.filter((r) => canRecipientFieldsBeModified(r, envelope.fields));
  const writable = (field: TLocalField) => recipients.some((r) => r.id === field.recipientId);
  const editable = enabled && selected.every(writable);
  const showFieldActions = Boolean(first) && editable;
  const canPaste = Boolean(session?.clipboard.current.length && session.clipboard.current.every(writable));
  const linkedCount = selected.filter((field) => field.groupId).length;
  const canGroup =
    selected.length > 1 &&
    canFieldTypeBeGrouped(first.type) &&
    selected.every((field) => field.type === first.type && field.recipientId === first.recipientId && !field.groupId);

  const focus = () => {
    if (session && session.active.current !== selection.clear) {
      session.active.current?.();
      session.active.current = selection.clear;
    }
    container.current?.focus({ preventScroll: true });
  };

  useEffect(
    () => () => {
      if (session && session.active.current === selection.clear) {
        session.active.current = null;
      }
    },
    [session?.active, selection.clear],
  );

  const applyOffset = (items: TLocalField[], delta: Offset, copy: boolean) => {
    if (!items.length || !items.every(writable)) {
      return;
    }
    const offset = boundOffset(items, delta);
    const moved = translateFields(items, offset);
    if (copy) {
      const ids = fields.duplicate(moved);
      repeat.current = { ids, offset };
    } else {
      repeat.current = null;
      editorFields.updateFieldsByFormId(
        moved.map(({ formId, positionX, positionY }) => ({ formId, updates: { positionX, positionY } })),
      );
    }
  };

  const duplicate = () => {
    const last = repeat.current;
    const same =
      last && last.ids.length === selected.length && selected.every((field) => last.ids.includes(field.formId));
    applyOffset(selected, same ? last.offset : defaultOffset, true);
    focus();
  };

  const copy = () => {
    if (session && selected.length) {
      session.clipboard.current = structuredClone(selected);
      pastePoint.current = undefined;
    }
  };

  const cut = () => {
    if (!session || !showFieldActions) {
      return;
    }
    copy();
    fields.deleteSelected();
  };

  const paste = (at?: Offset) => {
    const source = session?.clipboard.current;
    if (!source?.length) {
      return;
    }
    const samePage = source[0].page === canvas.pageNumber && source[0].envelopeItemId === itemId;
    const items = source.map((field) => ({ ...field, page: canvas.pageNumber, envelopeItemId: itemId }));
    const offset = at
      ? { x: at.x - Math.min(...items.map((f) => f.positionX)), y: at.y - Math.min(...items.map((f) => f.positionY)) }
      : samePage
        ? defaultOffset
        : { x: 0, y: 0 };
    applyOffset(items, offset, true);
    pastePoint.current = undefined;
    repeat.current = null;
  };

  const group = (groupId: string | null) => {
    editorFields.updateFieldsByFormId(selected.map(({ formId }) => ({ formId, updates: { groupId } })));
  };
  const align = (axis: Axis, alignment: Alignment) => {
    editorFields.updateFieldsByFormId(layoutFields(selected, axis, alignment));
  };
  const clear = () => {
    fields.clearPending();
    selection.clear();
    repeat.current = null;
  };
  const nudge = (x: number, y: number) => {
    applyOffset(
      selected,
      { x: (100 * x) / canvas.unscaledViewport.width, y: (100 * y) / canvas.unscaledViewport.height },
      false,
    );
  };
  useHotkeys(
    [
      { hotkey: 'Mod+D', callback: duplicate },
      { hotkey: 'Mod+X', callback: cut },
      { hotkey: 'Mod+C', callback: copy },
      { hotkey: 'Mod+V', callback: () => paste(pastePoint.current) },
      {
        hotkey: 'Mod+Z',
        callback: () => {
          clear();
          editorFields.undo();
        },
      },
      {
        hotkey: 'Mod+Shift+Z',
        callback: () => {
          clear();
          editorFields.redo();
        },
      },
      { hotkey: 'Delete', callback: fields.deleteSelected },
      { hotkey: 'Backspace', callback: fields.deleteSelected },
      { hotkey: 'Escape', callback: clear },
      { hotkey: '?', callback: () => setHelp(true) },
      { hotkey: 'Space', callback: () => {} },
      { hotkey: 'ArrowLeft', callback: () => nudge(-1, 0) },
      { hotkey: 'ArrowRight', callback: () => nudge(1, 0) },
      { hotkey: 'ArrowUp', callback: () => nudge(0, -1) },
      { hotkey: 'ArrowDown', callback: () => nudge(0, 1) },
      { hotkey: 'Shift+ArrowLeft', callback: () => nudge(-10, 0) },
      { hotkey: 'Shift+ArrowRight', callback: () => nudge(10, 0) },
      { hotkey: 'Shift+ArrowUp', callback: () => nudge(0, -10) },
      { hotkey: 'Shift+ArrowDown', callback: () => nudge(0, 10) },
    ],
    { target: container, enabled: editable && !selection.isTransforming && !help, preventDefault: true },
  );

  useEffect(() => {
    const element = container.current;
    if (!session || !element || !enabled) {
      return;
    }
    const pages = session.pages.current;
    pages.set(element, {
      canvas,
      receive: (items, copy) => {
        if (!items.every(writable)) {
          return;
        }
        focus();
        pastePoint.current = undefined;
        repeat.current = null;
        if (copy) {
          fields.duplicate(items);
        } else {
          fields.selectAfterMove(items);
          editorFields.updateFieldsByFormId(
            items.map(({ formId, page, positionX, positionY }) => ({
              formId,
              updates: { page, positionX, positionY },
            })),
          );
        }
      },
    });
    return () => {
      pages.delete(element);
    };
  });

  const startDrag = useFieldDrag({ canvas, selection, pageFields: fields.localPageFields, commit: applyOffset });
  const rememberPoint = (event: MouseEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    pastePoint.current = {
      x: (100 * (event.clientX - box.left)) / box.width,
      y: (100 * (event.clientY - box.top)) / box.height,
    };
  };

  const onMouseDown = (event: MouseEvent) => {
    if (!enabled) {
      return;
    }
    focus();
    if (event.button !== 0) {
      event.stopPropagation();
      return;
    }
    const scroll = session?.scrollParent.current;
    if (space && scroll) {
      event.preventDefault();
      event.stopPropagation();
      const controller = new AbortController();
      const options = { signal: controller.signal };
      const left = scroll.scrollLeft,
        top = scroll.scrollTop;
      window.addEventListener(
        'mousemove',
        (e) => scroll.scrollTo(left + event.clientX - e.clientX, top + event.clientY - e.clientY),
        options,
      );
      const stop = () => controller.abort();
      window.addEventListener('mouseup', stop, options);
      window.addEventListener('blur', stop, options);
      return;
    }
    const target = getFieldAt(canvas, event);
    if (!target) {
      rememberPoint(event);
    } else {
      pastePoint.current = undefined;
      fields.clearPending();
      startDrag(event, target);
    }
  };
  const onContext = (event: MouseEvent) => {
    if (!enabled) {
      return;
    }
    focus();
    const hit = getFieldAt(canvas, event);
    const pointer = canvas.stage.current?.getPointerPosition();
    const node =
      hit ??
      selection.fieldGroups.find(
        (group) =>
          group.draggable() &&
          !group.findOne('.field-option') &&
          pointer &&
          Konva.Util.haveIntersection(group.getClientRect(), { ...pointer, width: 0, height: 0 }),
      );
    fields.clearPending();
    if (!node) {
      clear();
    } else if (!selection.isSelected(node)) {
      selection.select('field', [node]);
    }
    rememberPoint(event);
  };

  return (
    <>
      {selection.selection?.kind === 'field' && (
        <EnvelopeCanvasActionBar nodes={selection.fieldGroups} hidden={selection.isTransforming}>
          <EnvelopeCanvasFieldActionButtons
            selectedFieldFormIds={selection.fieldGroups.map((g) => g.id())}
            onDuplicate={duplicate}
            onDuplicateOnAllPages={fields.duplicateSelectedOnAllPages}
            onDelete={() => {
              fields.deleteSelected();
              focus();
            }}
            onChangeRecipient={fields.changeSelectedRecipient}
            onChangeFieldType={fields.changeSelectedType}
          />
        </EnvelopeCanvasActionBar>
      )}
      <ContextMenu>
        <ContextMenuTrigger asChild disabled={!enabled}>
          <div
            className="konva-container absolute inset-0 z-10 w-full focus-visible:ring-2 focus-visible:ring-primary/50"
            style={{ cursor: space ? 'grab' : undefined }}
            ref={container}
            role="application"
            aria-label={t`Form fields, page ${canvas.pageNumber}`}
            tabIndex={enabled ? 0 : -1}
            onMouseDownCapture={onMouseDown}
            onContextMenu={onContext}
          />
        </ContextMenuTrigger>
        <ContextMenuContent
          className="w-60 [&_svg]:mr-2 [&_svg]:size-4"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            focus();
          }}
        >
          {showFieldActions && (
            <>
              <ContextMenuItem onSelect={cut}>
                <ScissorsIcon />
                <Trans>Cut</Trans>
                <ContextMenuShortcut>{formatForDisplay('Mod+X')}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem onSelect={copy}>
                <CopyIcon />
                <Trans>Copy</Trans>
                <ContextMenuShortcut>{formatForDisplay('Mod+C')}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem onSelect={duplicate}>
                <CopyPlusIcon />
                <Trans>Duplicate</Trans>
                <ContextMenuShortcut>{formatForDisplay('Mod+D')}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem onSelect={fields.duplicateSelectedOnAllPages}>
                <SquareStackIcon />
                <Trans>Duplicate on all pages</Trans>
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuSub>
                <ContextMenuSubTrigger>
                  <UserCircleIcon />
                  <Trans>Change Recipient</Trans>
                </ContextMenuSubTrigger>
                <ContextMenuSubContent>
                  {recipients.map((r, i) => (
                    <ContextMenuItem key={r.id} onSelect={() => fields.changeSelectedRecipient(r.id)}>
                      {r.name || r.email || t`Recipient ${i + 1}`}
                    </ContextMenuItem>
                  ))}
                </ContextMenuSubContent>
              </ContextMenuSub>
              {selected.length > 1 && (
                <ContextMenuSub>
                  <ContextMenuSubTrigger>
                    <AlignStartVerticalIcon />
                    <Trans>Align and distribute</Trans>
                  </ContextMenuSubTrigger>
                  <ContextMenuSubContent>
                    <ContextMenuItem onSelect={() => align('x', 'start')}>
                      <Trans>Align left</Trans>
                    </ContextMenuItem>
                    <ContextMenuItem onSelect={() => align('x', 'center')}>
                      <Trans>Align horizontal centers</Trans>
                    </ContextMenuItem>
                    <ContextMenuItem onSelect={() => align('x', 'end')}>
                      <Trans>Align right</Trans>
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem onSelect={() => align('y', 'start')}>
                      <Trans>Align top</Trans>
                    </ContextMenuItem>
                    <ContextMenuItem onSelect={() => align('y', 'center')}>
                      <Trans>Align vertical centers</Trans>
                    </ContextMenuItem>
                    <ContextMenuItem onSelect={() => align('y', 'end')}>
                      <Trans>Align bottom</Trans>
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem disabled={selected.length < 3} onSelect={() => align('x', 'distribute')}>
                      <Trans>Distribute horizontally</Trans>
                    </ContextMenuItem>
                    <ContextMenuItem disabled={selected.length < 3} onSelect={() => align('y', 'distribute')}>
                      <Trans>Distribute vertically</Trans>
                    </ContextMenuItem>
                  </ContextMenuSubContent>
                </ContextMenuSub>
              )}
              {canGroup && (
                <ContextMenuItem
                  onSelect={() => group(generateFieldGroupId(editorFields.localFields.map((f) => f.groupId ?? '')))}
                >
                  <GroupIcon />
                  <Trans>Group fields</Trans>
                </ContextMenuItem>
              )}
              {linkedCount > 0 && (
                <ContextMenuItem onSelect={() => group(null)}>
                  <UngroupIcon />
                  {linkedCount === selected.length ? (
                    <Trans>Ungroup fields</Trans>
                  ) : (
                    <Trans>Ungroup linked fields ({linkedCount})</Trans>
                  )}
                </ContextMenuItem>
              )}
              <ContextMenuSeparator />
              <ContextMenuItem className="text-destructive" onSelect={fields.deleteSelected}>
                <TrashIcon />
                <Trans>Delete</Trans>
                <ContextMenuShortcut>⌫</ContextMenuShortcut>
              </ContextMenuItem>
            </>
          )}
          {canPaste && (
            <ContextMenuItem onSelect={() => paste(pastePoint.current)}>
              <ClipboardPasteIcon />
              <Trans>Paste here</Trans>
            </ContextMenuItem>
          )}
          {(showFieldActions || canPaste) && <ContextMenuSeparator />}
          <ContextMenuItem onSelect={() => setHelp(true)}>
            <KeyboardIcon />
            <Trans>Keyboard shortcuts</Trans>
            <ContextMenuShortcut>?</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="max-w-md">
          <DialogTitle>
            <Trans>Field shortcuts</Trans>
          </DialogTitle>
          <dl className="grid grid-cols-[1fr_auto] items-center gap-3 text-sm">
            {[
              [t`Add to selection`, t`Shift + click`],
              [t`Lock direction`, t`Shift + drag`],
              [t`Drag a copy`, t`Alt / Option + drag`],
              [t`Repeat duplicate`, formatForDisplay('Mod+D')],
              [
                t`Cut / copy / paste`,
                [formatForDisplay('Mod+X'), formatForDisplay('Mod+C'), formatForDisplay('Mod+V')].join(' / '),
              ],
              [t`Nudge / large nudge`, t`Arrows / Shift + arrows`],
              [t`Undo / redo`, [formatForDisplay('Mod+Z'), formatForDisplay('Mod+Shift+Z')].join(' / ')],
              [t`Pan`, t`Space + drag`],
              [t`Cancel or deselect`, 'Esc'],
              [t`Delete`, t`Delete / Backspace`],
            ].map(([label, keys]) => (
              <div className="contents" key={label}>
                <dt>{label}</dt>
                <dd className="text-right">
                  <kbd className="rounded border bg-muted px-1.5 py-0.5 text-xs">{keys}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </>
  );
};
