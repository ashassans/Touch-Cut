import {useEffect} from 'react';
import {ConfirmModal} from './components/common/ConfirmModal';
import {ToastContainer} from './components/common/ToastContainer';
import {ProjectDashboard} from './components/dashboard/ProjectDashboard';
import {EditorWorkspace} from './components/editor/EditorWorkspace';
import {OfflineIndicator} from './components/pwa/OfflineIndicator';
import {useEditorStore} from './store/editorStore';

export default function App() {
  const screen = useEditorStore((s) => s.screen);
  const initializeApp = useEditorStore((s) => s.initializeApp);

  useEffect(() => {
    void initializeApp();
  }, [initializeApp]);

  return (
    <>
      {screen === 'dashboard' ? <ProjectDashboard /> : <EditorWorkspace />}
      <ToastContainer />
      <ConfirmModal />
      <OfflineIndicator />
    </>
  );
}
