import { ModalSheet, PushButton } from '@/ui';

type Props = {
  bottom: number;
  onStay: () => void;
} & (
  | { mode: 'changes'; canSave: boolean; onSave: () => void; onDiscard: () => void }
  | { mode: 'confirm'; danger?: boolean; info?: boolean; title: string; message: string; label: string; onConfirm: () => void }
);

export function AccountDialog(props: Props) {
  const { bottom, onStay } = props;
  const confirm = props.mode === 'confirm';
  // Без анимации: закрытие панели не должно накладываться на переход экрана
  return (
    <ModalSheet
      animation="none"
      bottom={bottom}
      title={confirm ? props.title : 'Сохранить изменения?'}
      text={confirm ? props.message : props.canSave ? 'Если выйти без сохранения, правки пропадут.' : 'Проверьте поля перед сохранением.'}
      onClose={onStay}
    >
      {confirm ? <PushButton label={props.label} onPress={props.onConfirm} kind={props.danger === false ? 'primary' : 'danger'} /> : (
        <>
          {props.canSave ? <PushButton label="Сохранить" onPress={props.onSave} kind="primary" /> : null}
          <PushButton label="Выйти без сохранения" onPress={props.onDiscard} kind="danger" />
        </>
      )}
      {(!confirm || !props.info) && <PushButton label={confirm ? 'Отмена' : 'Продолжить редактирование'} onPress={onStay} />}
    </ModalSheet>
  );
}
