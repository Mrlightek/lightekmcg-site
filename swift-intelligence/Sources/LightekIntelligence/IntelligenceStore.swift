import CoreData
import Foundation

/// Additive SQLite store in the existing application's support folder.
/// The Studio v1 project/asset database is never opened or modified here.
public final class IntelligenceStore {
    private let container: NSPersistentContainer
    private let context: NSManagedObjectContext
    public let url: URL

    public init(directory: URL) throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        url = directory.appendingPathComponent("LightekIntelligence.sqlite")
        let model = NSManagedObjectModel()
        model.versionIdentifiers = ["1"]
        let entity = NSEntityDescription()
        entity.name = "IntelligenceRun"
        entity.managedObjectClassName = NSStringFromClass(NSManagedObject.self)
        func attr(_ name: String, _ type: NSAttributeType, indexed: Bool = false) -> NSAttributeDescription {
            let a = NSAttributeDescription()
            a.name = name
            a.attributeType = type
            a.isOptional = false
            a.isIndexed = indexed
            return a
        }
        entity.properties = [
            attr("id", .UUIDAttributeType, indexed: true),
            attr("projectID", .UUIDAttributeType, indexed: true),
            attr("documentDigest", .stringAttributeType, indexed: true),
            attr("created", .dateAttributeType),
            attr("payload", .binaryDataAttributeType)
        ]
        entity.uniquenessConstraints = [["id"]]
        model.entities = [entity]
        let c = NSPersistentContainer(name: "LightekIntelligence", managedObjectModel: model)
        // No destructive fallback if SQLite fails to open or migrate.
        try c.persistentStoreCoordinator.addPersistentStore(ofType: NSSQLiteStoreType,
            configurationName: nil, at: url,
            options: [NSMigratePersistentStoresAutomaticallyOption: true,
                      NSInferMappingModelAutomaticallyOption: true])
        let managed = c.newBackgroundContext()
        managed.mergePolicy = NSErrorMergePolicy
        container = c
        context = managed
    }

    private func perform<T>(_ work: () throws -> T) throws -> T {
        var result: Result<T, Error>?
        context.performAndWait { result = Result { try work() } }
        guard let outcome = result else { throw IntelligenceError.storageIntegrity }
        return try outcome.get()
    }

    func append(_ run: IntelligenceRun) throws {
        try perform {
            let req = NSFetchRequest<NSManagedObject>(entityName: "IntelligenceRun")
            req.predicate = NSPredicate(format: "id == %@", run.id as NSUUID)
            guard try context.count(for: req) == 0 else { throw IntelligenceError.duplicateRun }
            let object = NSEntityDescription.insertNewObject(forEntityName: "IntelligenceRun", into: context)
            object.setValue(run.id, forKey: "id")
            object.setValue(run.project.id, forKey: "projectID")
            object.setValue(run.project.documentDigest, forKey: "documentDigest")
            object.setValue(run.created, forKey: "created")
            do {
                object.setValue(try Canonical.data(run), forKey: "payload")
                try context.save()
            } catch {
                context.rollback()
                throw error
            }
        }
    }

    public func history(for project: IntelligenceProject) throws -> [IntelligenceRun] {
        try perform {
            let req = NSFetchRequest<NSManagedObject>(entityName: "IntelligenceRun")
            req.predicate = NSPredicate(format: "projectID == %@ AND documentDigest == %@",
                                        project.id as NSUUID, project.documentDigest)
            req.sortDescriptors = [NSSortDescriptor(key: "created", ascending: false)]
            return try context.fetch(req).compactMap { row in
                guard let data = row.value(forKey: "payload") as? Data,
                      let id = row.value(forKey: "id") as? UUID else { throw IntelligenceError.storageIntegrity }
                let run = try JSONDecoder().decode(IntelligenceRun.self, from: data)
                guard run.id == id, run.project.id == project.id,
                      run.project.documentDigest == project.documentDigest,
                      run.resultDigest == Canonical.hash(try Canonical.data(run.result))
                    else { throw IntelligenceError.storageIntegrity }
                // Legacy source revision may distinguish two identical snapshots.
                return run.project == project ? run : nil
            }
        }
    }
}
