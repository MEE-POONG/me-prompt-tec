import { Loading } from "../../../components/ai-express/shared.jsx";
import "../../../components/ai-express/ai-express.css";

export default function PageLoading() {
  return <div className="aix aix-loading" lang="th">
    <Loading count={1} kind="aix-hero-skeleton" />
    <Loading count={3} kind="aix-lesson-skeleton" />
  </div>;
}
